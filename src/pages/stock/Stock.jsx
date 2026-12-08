"use client"

import { useState, useEffect, useCallback } from 'react'
import { 
  Package, 
  Plus, 
  Pencil, 
  Trash2, 
  Archive,
  RotateCcw,
  Search, 
  AlertTriangle, 
  X,
  ChevronUp,
  ChevronDown,
  Grid3X3
} from 'lucide-react'
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useData } from "@/context/DataContext"
import { AuthContext } from "@/context/AuthContext"
import { useContext } from "react"
import { toast } from "sonner"
import { getStockInsertErrorMessage } from '@/lib/stockInsert'
import { getStockCostPrices, isOwnerWithAal2, setStockCostPrice } from '@/lib/stockCostPrice'

// ✅ ADD: Security utilities for sanitization
import { useSanitize } from '@/hooks/useSanitize'
import { logSecurityEvent, SECURITY_EVENTS } from '@/lib/securityLogger'

const getStockView = (item) => {
  if (item.is_active === true) return 'active'
  if (item.is_active === false) return 'archived'
  return 'review'
}

const getStockStatus = (quantity) => {
  if (quantity <= 5) return 'critical'
  if (quantity <= 10) return 'low'
  return 'healthy'
}

const StockBadge = ({ quantity }) => {
  const status = getStockStatus(quantity)
  const config = {
    healthy: { label: 'In Stock', class: 'bg-green-100 text-green-700 border-green-200', icon: '🟢' },
    low: { label: 'Low Stock', class: 'bg-yellow-100 text-yellow-700 border-yellow-200', icon: '🟡' },
    critical: { label: 'Critical', class: 'bg-red-100 text-red-700 border-red-200', icon: '🔴' }
  }
  const { label, class: className, icon } = config[status]
  return (
    <span className={`text-xs px-2 py-1 rounded-full border ${className}`}>
      {icon} {label} ({quantity})
    </span>
  )
}

const SortIcon = ({ column, sortColumn, sortDirection }) => {
  if (sortColumn !== column) return <ChevronUp className="w-4 h-4 text-muted-foreground/30" />
  return sortDirection === 'asc'
    ? <ChevronUp className="w-4 h-4 text-primary" />
    : <ChevronDown className="w-4 h-4 text-primary" />
}

export default function Stock() {
  const [stock, setStock] = useState([])
  const [costPrices, setCostPrices] = useState({})
  const [loading, setLoading] = useState(true)
  const [editingItem, setEditingItem] = useState(null)
  const [addingNew, setAddingNew] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [archiveConfirm, setArchiveConfirm] = useState(null)
  const [restoreConfirm, setRestoreConfirm] = useState(null)
  const [stockView, setStockView] = useState('active')
  const [showOverview, setShowOverview] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  
  // Search and filter
  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [stockFilter, setStockFilter] = useState('all')
  
  // Sorting
  const [sortColumn, setSortColumn] = useState('product_name')
  const [sortDirection, setSortDirection] = useState('asc')

  const { getStock, createStock, updateStock, deleteStock, archiveStock, restoreStock } = useData()
  const auth = useContext(AuthContext) || null
  const isAttendant = auth?.userRole === 'attendant'

  // ✅ ADD: Sanitization hook
  // eslint-disable-next-line no-unused-vars
  const { sanitize, sanitizeForm } = useSanitize()

  // Load stock
  const loadStock = useCallback(async () => {
    try {
      setLoading(true)
      const data = await getStock()
      setStock(data || [])
    } catch (err) {
      console.error('Failed to load stock:', err)
      toast.error('Failed to load stock')
      setStock([])
    } finally {
      setLoading(false)
    }
  }, [getStock])

  // Load on mount
  useEffect(() => {
    let cancelled = false
    const run = async () => {
      if (cancelled) return
      await loadStock()
    }
    run()
    return () => { cancelled = true }
  }, [loadStock])

  // Load protected cost prices for eligible owners only.
  useEffect(() => {
    let cancelled = false
    const run = async () => {
      if (isAttendant || auth?.userRole !== 'owner' || !auth?.user) {
        if (!cancelled) setCostPrices({})
        return
      }
      const eligible = await isOwnerWithAal2()
      if (cancelled || !eligible) { if (!cancelled) setCostPrices({}); return }
      try {
        const rows = await getStockCostPrices((stock || []).map(s => s.id))
        if (cancelled) return
        const map = {}
        for (const r of rows) map[r.stock_id] = r.cost_price
        setCostPrices(map)
      } catch {
        if (!cancelled) setCostPrices({})
      }
    }
    run()
    return () => { cancelled = true }
  }, [stock, isAttendant, auth?.user, auth?.userRole])

  const handleEditCostPrice = async (stockId) => {
    const current = costPrices[stockId]
    const input = window.prompt('Enter new cost price (KES):', current !== undefined ? String(current) : '')
    if (input === null) return
    if (!auth?.user || auth?.userRole !== 'owner') { toast.error('Not authorized'); return }
    const eligible = await isOwnerWithAal2()
    if (!eligible) { toast.error('Not authorized'); return }
    try {
      const row = await setStockCostPrice(stockId, input)
      setCostPrices(prev => ({ ...prev, [stockId]: row.cost_price }))
      toast.success('Cost price updated')
    } catch (err) {
      toast.error(err?.message || 'Failed to update cost price')
    }
  }

  // Get unique categories
  const categories = [...new Set(stock.map(item => item.category).filter(Boolean))]

  // Stock stats
  const handleSubmit = useCallback(async (formData) => {
    // ✅ STEP 1: Sanitize text fields only (keep numbers as numbers)
    const sanitizedData = {
      ...sanitizeForm({
        product_name: formData.product_name,
        category: formData.category
      }),
      // ✅ Keep numeric fields as numbers (don't sanitize numbers)
      quantity: formData.quantity,
      selling_price: formData.selling_price,
      reorder_level: formData.reorder_level,
      // Stock status is controlled only by the explicit archive/restore actions.
      // Do not include it in ordinary edits, which could overwrite a concurrent status change.
      is_active: editingItem ? undefined : formData.is_active
    }
    
    try {
      if (editingItem) {
        // ✅ Update existing stock with sanitized data
        await updateStock(editingItem.id, sanitizedData)
        
        // ✅ Log security event
        await logSecurityEvent(SECURITY_EVENTS.DATA_UPDATE, {
          table: 'stock',
          recordId: editingItem.id,
          product: sanitizedData.product_name,
          changes: { quantity: sanitizedData.quantity, price: sanitizedData.selling_price }
        })
        
        setEditingItem(null)
        setShowEditModal(false)
        toast.success('Product updated!')
      } else {
        // ✅ Create new stock with sanitized data
        const newStock = await createStock(sanitizedData)
        if (!newStock?.id) throw new Error('Stock insert returned no record')
        
        // ✅ Log security event
        await logSecurityEvent(SECURITY_EVENTS.DATA_CREATE, {
          table: 'stock',
          recordId: newStock?.id,
          product: sanitizedData.product_name
        })
        
        setAddingNew(false)
        toast.success('Product added!')
      }
      await loadStock()
      return true
    } catch (err) {
      console.error('Save stock error:', err)
      toast.error(editingItem ? 'Failed to save product' : getStockInsertErrorMessage(err))
      return false
    }
  }, [editingItem, createStock, updateStock, loadStock, sanitizeForm])

  // ✅ UPDATED: Handle delete with security logging
  const handleDelete = useCallback(async (item) => {
    try {
      await deleteStock(item.id)
      
      // ✅ Log security event
      await logSecurityEvent(SECURITY_EVENTS.DATA_DELETE, {
        table: 'stock',
        recordId: item.id,
        product: item.product_name
      })
      
      await loadStock()
      toast.success('Product deleted')
      setDeleteConfirm(null)
    } catch (err) {
      console.error('Delete stock error:', err)
      toast.error('Failed to delete product')
    }
  }, [deleteStock, loadStock])

  // ✅ NEW: Handle archive with security logging
  const handleArchive = useCallback(async (item) => {
    try {
      await archiveStock(item.id)
      
      // ✅ Log security event
      await logSecurityEvent(SECURITY_EVENTS.DATA_UPDATE, {
        table: 'stock',
        recordId: item.id,
        product: item.product_name,
        action: 'archived'
      })
      
      await loadStock()
      toast.success('Product archived')
      setArchiveConfirm(null)
    } catch (err) {
      console.error('Archive stock error:', err)
      if (err.name === 'StockUpdateError') toast.error(err.message)
    }
  }, [archiveStock, loadStock])

  const handleRestore = useCallback(async (item) => {
    try {
      await restoreStock(item.id)
      await logSecurityEvent(SECURITY_EVENTS.DATA_UPDATE, {
        table: 'stock', recordId: item.id, product: item.product_name, action: 'restored'
      })
      await loadStock()
      toast.success('Product restored')
      setRestoreConfirm(null)
    } catch (err) {
      console.error('Restore stock error:', err)
      if (err.name === 'StockUpdateError') toast.error(err.message)
    }
  }, [restoreStock, loadStock])

  // Handle sort
  const handleSort = useCallback((column) => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
    } else {
      setSortColumn(column)
      setSortDirection('asc')
    }
  }, [sortColumn, sortDirection])

  // Filter and sort stock
  const filteredStock = useCallback(() => {
    let filtered = stock.filter(item => {
      if (getStockView(item) !== stockView) return false
      const matchesSearch = 
        item.product_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.category?.toLowerCase().includes(searchTerm.toLowerCase())
      
      if (!matchesSearch) return false
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false
      if (stockFilter !== 'all') {
        const status = getStockStatus(item.quantity)
        if (status !== stockFilter) return false
      }
      return true
    })

    filtered.sort((a, b) => {
      let aVal, bVal
      switch (sortColumn) {
        case 'product_name':
          aVal = a.product_name?.toLowerCase() || ''
          bVal = b.product_name?.toLowerCase() || ''
          break
        case 'category':
          aVal = a.category?.toLowerCase() || ''
          bVal = b.category?.toLowerCase() || ''
          break
        case 'quantity':
          aVal = a.quantity || 0
          bVal = b.quantity || 0
          break
        case 'selling_price':
          aVal = a.selling_price || 0
          bVal = b.selling_price || 0
          break
        default:
          aVal = a.product_name?.toLowerCase() || ''
          bVal = b.product_name?.toLowerCase() || ''
      }
      if (aVal < bVal) return sortDirection === 'asc' ? -1 : 1
      if (aVal > bVal) return sortDirection === 'asc' ? 1 : -1
      return 0
    })

    return filtered
  }, [stock, stockView, searchTerm, categoryFilter, stockFilter, sortColumn, sortDirection])

  // Stock stats
  const activeStock = stock.filter(item => item.is_active === true)
  const stockStats = {
    total: activeStock.length,
    healthy: activeStock.filter(item => getStockStatus(item.quantity) === 'healthy').length,
    low: activeStock.filter(item => getStockStatus(item.quantity) === 'low').length,
    critical: activeStock.filter(item => getStockStatus(item.quantity) === 'critical').length,
    totalValue: activeStock.reduce((sum, item) => sum + (item.quantity * item.selling_price), 0)
  }

  // Format KES
  const formatKES = (amount) => new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: 'KES',
    minimumFractionDigits: 0
  }).format(amount || 0)

  // Open edit modal
  const openEditModal = useCallback((item) => {
    setEditingItem(item)
    setAddingNew(false)
    setShowEditModal(true)
  }, [])

  // Close edit modal
  const closeEditModal = useCallback(() => {
    setEditingItem(null)
    setShowEditModal(false)
  }, [])

  return (
    <div className="space-y-6 animate-fade-in">
      
      {/* Page Header */}
      <div className="flex items-center justify-between pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-linear-to-br from-primary/20 to-primary-light/20 flex items-center justify-center shadow-sm">
            <Package className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gradient">Stock Inventory</h1>
            <p className="text-sm text-muted-foreground">Manage your products and inventory levels</p>
          </div>
        </div>
      </div>

      {/* Owner-only protected cost prices */}
      {!isAttendant && auth?.userRole === 'owner' && (
        <div className="card p-4">
          <h2 className="text-lg font-semibold mb-2">Protected Cost Prices (Owner)</h2>
          {Object.keys(costPrices).length === 0 ? (
            <p className="text-sm text-muted-foreground">No protected cost prices loaded or available.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {stock.map(item => (
                <li key={item.id} className="flex justify-between items-center gap-2">
                  <span>{item.product_name}</span>
                  <span className="flex items-center gap-2">
                    {costPrices[item.id] !== undefined ? `KES ${Number(costPrices[item.id]).toFixed(2)}` : '—'}
                    <button type="button" className="text-xs text-primary underline" onClick={() => handleEditCostPrice(item.id)}>Edit</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Stock Stats Overview */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="card hover-lift-subtle">
          <div className="text-sm text-muted-foreground mb-1">Active Products</div>
          <div className="text-2xl font-bold text-foreground">{stockStats.total}</div>
        </div>
        <div className="card hover-lift-subtle">
          <div className="text-sm text-muted-foreground mb-1">🟢 Healthy</div>
          <div className="text-2xl font-bold text-green-600">{stockStats.healthy}</div>
        </div>
        <div className="card hover-lift-subtle">
          <div className="text-sm text-muted-foreground mb-1">🟡 Low Stock</div>
          <div className="text-2xl font-bold text-yellow-600">{stockStats.low}</div>
        </div>
        <div className="card hover-lift-subtle">
          <div className="text-sm text-muted-foreground mb-1">🔴 Critical</div>
          <div className="text-2xl font-bold text-red-600">{stockStats.critical}</div>
        </div>
        <div className="card hover-lift-subtle">
          <div className="text-sm text-muted-foreground mb-1">Inventory Value</div>
          <div className="text-2xl font-bold text-primary">{formatKES(stockStats.totalValue)}</div>
        </div>
      </div>

      {/* Product Overview Toggle Button */}
      <div className="flex justify-center">
        <Button
          variant="outline"
          onClick={() => setShowOverview(!showOverview)}
          className="rounded-xl px-6 hover-lift-subtle border-border/30"
        >
          <Grid3X3 className="w-4 h-4 mr-2" />
          {showOverview ? 'Hide' : 'Show'} Product Overview
          <ChevronUp className={`w-4 h-4 ml-2 transition-transform ${showOverview ? '' : 'rotate-180'}`} />
        </Button>
      </div>

      {/* Product Overview Grid */}
      {showOverview && (
        <div className="card animate-fade-in">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Package className="w-5 h-5 text-primary" />
              Product Overview
            </h2>
            <span className="text-sm text-muted-foreground">
              {stock.filter(item => getStockView(item) === stockView).length} products
            </span>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {stock.filter(item => getStockView(item) === stockView).map((item) => {
              const status = getStockStatus(item.quantity)
              const statusConfig = {
                healthy: { class: 'bg-green-100 text-green-700', icon: '🟢' },
                low: { class: 'bg-yellow-100 text-yellow-700', icon: '🟡' },
                critical: { class: 'bg-red-100 text-red-700', icon: '🔴' }
              }
              const { class: statusClass, icon } = statusConfig[status]
              
              return (
                <div key={item.id} className="rounded-xl p-3 border border-border/30 bg-card hover:border-primary/30 transition-all hover-lift-subtle">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm truncate">{item.product_name}</div>
                      {getStockView(item) === 'review' && (
                        <span className="text-xs font-medium text-amber-700">Inactive — needs review (is_active is NULL)</span>
                      )}
                      <div className="text-xs text-muted-foreground truncate">{item.category?.replace(/-/g, ' ')}</div>
                    </div>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${statusClass}`}>
                      {icon} {item.quantity}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Price:</span>
                    <span className="font-medium text-primary">{formatKES(item.selling_price)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground mt-1">
                    <span>Value:</span>
                    <span className="font-medium">{formatKES(item.quantity * item.selling_price)}</span>
                  </div>
                  
                  {/* Edit Button - Opens Modal */}
                  <div className="flex gap-2 mt-3 pt-2 border-t border-border/20">
                    <Button 
                      size="sm" 
                      variant="outline"
                      className="flex-1 rounded-lg text-xs h-8"
                      onClick={() => openEditModal(item)}
                    >
                      <Pencil className="w-3 h-3 mr-1" />
                      Edit
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
          
          {stock.length === 0 && (
            <div className="text-center text-muted-foreground py-8">
              <Package className="w-12 h-12 mx-auto mb-2 opacity-50" />
              <p>No products in inventory</p>
            </div>
          )}
        </div>
      )}

      {/* Search and Filter Bar */}
      <div className="card p-4">
        <div className="flex flex-col md:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search products..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 rounded-xl"
            />
          </div>
          
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-full md:w-40 rounded-xl">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {categories.map(cat => (
                <SelectItem key={cat} value={cat}>{cat.replace(/-/g, ' ').toUpperCase()}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          
          <Select value={stockFilter} onValueChange={setStockFilter}>
            <SelectTrigger className="w-full md:w-40 rounded-xl">
              <SelectValue placeholder="Stock Level" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Levels</SelectItem>
              <SelectItem value="healthy">🟢 Healthy</SelectItem>
              <SelectItem value="low">🟡 Low Stock</SelectItem>
              <SelectItem value="critical">🔴 Critical</SelectItem>
            </SelectContent>
          </Select>
          
          <Button 
            onClick={() => { setAddingNew(true); setEditingItem(null); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
            className="btn-primary-gradient rounded-xl hover-lift-subtle"
          >
            <Plus className="w-4 h-4 mr-2" />
            Add Product
          </Button>
        </div>
      </div>

      {/* Low Stock Alerts */}
      {stockStats.critical > 0 && (
        <div className="card border-warning/30">
          <div className="flex items-center gap-2 mb-4">
            <AlertTriangle className="w-5 h-5 text-warning" />
            <h2 className="text-lg font-semibold">Critical Stock Alert</h2>
            <span className="text-sm text-muted-foreground">({stockStats.critical} items need immediate restock)</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {activeStock.filter(item => getStockStatus(item.quantity) === 'critical').slice(0, 6).map(item => (
              <div key={item.id} className="rounded-xl p-3 bg-red-50 border border-red-200 hover-lift-subtle">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-foreground">{item.product_name}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                    {item.quantity} left
                  </span>
                </div>
                <div className="text-sm text-muted-foreground mt-1">{item.category}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Product Form */}
      {addingNew && !editingItem && (
        <div className="card animate-fade-in-up">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Plus className="w-5 h-5 text-primary" />
              Add New Product
            </h2>
            <Button 
              variant="ghost" 
              size="sm" 
              onClick={() => setAddingNew(false)}
              className="hover-lift-subtle"
            >
              <X className="w-4 h-4 mr-2" />
              Cancel
            </Button>
          </div>
          <StockForm 
            onSubmit={handleSubmit}
            editingItem={null}
            onCancel={() => setAddingNew(false)}
          />
        </div>
      )}

      {/* ✅ EDIT MODAL - Popup for editing */}
      {showEditModal && editingItem && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 animate-fade-in">
          <div className="card max-w-2xl w-full shadow-xl relative">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-border/20">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Pencil className="w-5 h-5 text-primary" />
                Edit Product
              </h2>
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={closeEditModal}
                className="hover-lift-subtle"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
            
            <StockForm 
              onSubmit={handleSubmit}
              editingItem={editingItem}
              onCancel={closeEditModal}
            />
          </div>
        </div>
      )}

      {/* Stock Table */}
      <div className="card">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <h2 className="text-lg font-semibold">
            {stockView === 'active' ? 'Active Products' : stockView === 'archived' ? 'Archived Products' : 'Inactive — Needs Review'} ({filteredStock().length})
          </h2>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Button className="shrink-0" variant={stockView === 'active' ? 'default' : 'outline'} size="sm" onClick={() => setStockView('active')}>
              Active ({stock.filter(item => item.is_active === true).length})
            </Button>
            <Button className="shrink-0" variant={stockView === 'archived' ? 'default' : 'outline'} size="sm" onClick={() => setStockView('archived')}>
              Archived ({stock.filter(item => item.is_active === false).length})
            </Button>
            <Button className="shrink-0" variant={stockView === 'review' ? 'default' : 'outline'} size="sm" onClick={() => setStockView('review')}>
              Needs review ({stock.filter(item => item.is_active === null || item.is_active === undefined).length})
            </Button>
          </div>
        </div>
        
        {loading && (
          <div className="space-y-3">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="h-14 bg-muted rounded-xl animate-pulse" />
            ))}
          </div>
        )}
        
        {!loading && filteredStock().length === 0 && (
          <div className="text-center text-muted-foreground py-12">
            <div className="w-16 h-16 rounded-full bg-secondary mx-auto mb-3 flex items-center justify-center">
              <Package className="w-8 h-8 text-muted-foreground" />
            </div>
            <p className="text-lg font-medium mb-2">
              {searchTerm || categoryFilter !== 'all' || stockFilter !== 'all'
                ? 'No products match your filters' 
                : 'No products in inventory'}
            </p>
            <p className="text-sm mb-4">
              {searchTerm || categoryFilter !== 'all' || stockFilter !== 'all'
                ? 'Try adjusting your filters'
                : 'Add your first product to get started'}
            </p>
            {!searchTerm && categoryFilter === 'all' && stockFilter === 'all' && (
              <Button 
                onClick={() => { setAddingNew(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
                className="btn-primary-gradient rounded-xl"
              >
                <Plus className="w-4 h-4 mr-2" />
                Add Product
              </Button>
            )}
          </div>
        )}
        
        {!loading && filteredStock().length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border/20">
                  <th className="text-left py-3 px-4 font-medium text-muted-foreground cursor-pointer hover:text-primary transition-colors hover-lift-subtle" onClick={() => handleSort('product_name')}>
                    <div className="flex items-center gap-2">Product<SortIcon column="product_name" sortColumn={sortColumn} sortDirection={sortDirection} /></div>
                  </th>
                  <th className="text-left py-3 px-4 font-medium text-muted-foreground cursor-pointer hover:text-primary transition-colors hover-lift-subtle" onClick={() => handleSort('category')}>
                    <div className="flex items-center gap-2">Category<SortIcon column="category" sortColumn={sortColumn} sortDirection={sortDirection} /></div>
                  </th>
                  <th className="text-right py-3 px-4 font-medium text-muted-foreground cursor-pointer hover:text-primary transition-colors hover-lift-subtle" onClick={() => handleSort('quantity')}>
                    <div className="flex items-center justify-end gap-2">Quantity<SortIcon column="quantity" sortColumn={sortColumn} sortDirection={sortDirection} /></div>
                  </th>
                  <th className="text-right py-3 px-4 font-medium text-muted-foreground cursor-pointer hover:text-primary transition-colors hover-lift-subtle" onClick={() => handleSort('selling_price')}>
                    <div className="flex items-center justify-end gap-2">Price<SortIcon column="selling_price" sortColumn={sortColumn} sortDirection={sortDirection} /></div>
                  </th>
                  <th className="text-center py-3 px-4 font-medium text-muted-foreground">Status</th>
                  <th className="text-right py-3 px-4 font-medium text-muted-foreground">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStock().map((item) => (
                  <tr key={item.id} className="border-b border-border/10 hover:bg-primary/5 transition-colors group">
                    <td className="py-4 px-4">
                      <div className="font-medium text-foreground">{item.product_name}</div>
                      {getStockView(item) === 'review' && (
                        <span className="text-xs font-medium text-amber-700">Inactive — needs review (is_active is NULL)</span>
                      )}
                    </td>
                    <td className="py-4 px-4"><span className="text-sm text-muted-foreground">{item.category?.replace(/-/g, ' ').toUpperCase() || '—'}</span></td>
                    <td className="py-4 px-4 text-right"><div className="font-mono font-medium text-foreground">{item.quantity}</div><div className="text-xs text-muted-foreground">units</div></td>
                    <td className="py-4 px-4 text-right"><div className="font-mono font-semibold text-primary">{formatKES(item.selling_price)}</div></td>
                    <td className="py-4 px-4 text-center"><StockBadge quantity={item.quantity} /></td>
                    <td className="py-4 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button size="sm" variant="ghost" className="h-8 w-8 p-0 hover:bg-primary/10 hover:text-primary hover-lift-subtle" onClick={() => openEditModal(item)}>
                          <Pencil className="w-4 h-4" />
                        </Button>
                        {item.is_active === false ? (
                          <Button size="sm" variant="ghost" className="h-8 w-8 p-0 hover:bg-primary/10 hover:text-primary" onClick={() => setRestoreConfirm(item)} title="Restore product">
                            <RotateCcw className="w-4 h-4" />
                          </Button>
                        ) : item.is_active === true ? (
                          <Button size="sm" variant="ghost" className="h-8 w-8 p-0 hover:bg-warning/10 hover:text-warning hover-lift-subtle" onClick={() => setArchiveConfirm(item)} title="Archive product">
                            <Archive className="w-4 h-4" />
                          </Button>
                        ) : (
                          <Button size="sm" variant="ghost" disabled title="Inactive — needs review; NULL is_active cannot be archived or restored here">
                            <AlertTriangle className="w-4 h-4" />
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" disabled title="Permanent deletion disabled pending production FK and RLS verification" className="h-8 w-8 p-0 opacity-40 cursor-not-allowed">
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Archive Confirmation Dialog */}
      {archiveConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 animate-fade-in">
          <div className="card max-w-md w-full shadow-xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-warning/10 flex items-center justify-center">
                <Archive className="w-5 h-5 text-warning" />
              </div>
              <h3 className="text-lg font-semibold">Archive Product?</h3>
            </div>
            <p className="text-muted-foreground mb-6">
              Are you sure you want to archive <strong>{archiveConfirm.product_name}</strong>? It will be hidden from inventory but can be restored later.
            </p>
            <div className="flex gap-3 justify-end">
              <Button variant="outline" onClick={() => setArchiveConfirm(null)} className="rounded-xl px-6">Cancel</Button>
              <Button onClick={() => handleArchive(archiveConfirm)} className="rounded-xl px-6 bg-warning text-white hover:bg-warning/90">Archive</Button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Confirmation Dialog */}
      {restoreConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 animate-fade-in">
          <div className="card max-w-md w-full shadow-xl">
            <div className="flex items-center gap-3 mb-4">
              <RotateCcw className="w-5 h-5 text-primary" />
              <h3 className="text-lg font-semibold">Restore Product?</h3>
            </div>
            <p className="text-muted-foreground mb-6">Restore <strong>{restoreConfirm.product_name}</strong> to active inventory?</p>
            <div className="flex gap-3 justify-end">
              <Button variant="outline" onClick={() => setRestoreConfirm(null)}>Cancel</Button>
              <Button onClick={() => handleRestore(restoreConfirm)}>Restore</Button>
            </div>
          </div>
        </div>
      )}

      {/* Delete is intentionally disabled until production constraints are verified. */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 animate-fade-in">
          <div className="card max-w-md w-full shadow-xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-destructive" />
              </div>
              <h3 className="text-lg font-semibold">Delete Product?</h3>
            </div>
            <p className="text-muted-foreground mb-6">
              Are you sure you want to delete <strong>{deleteConfirm.product_name}</strong>? This action cannot be undone.
            </p>
            <div className="flex gap-3 justify-end">
              <Button variant="outline" onClick={() => setDeleteConfirm(null)} className="rounded-xl px-6">Cancel</Button>
              <Button variant="destructive" onClick={() => handleDelete(deleteConfirm)} className="rounded-xl px-6">Delete</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// Stock Form Component (unchanged - sanitization handled in parent)
function StockForm({ onSubmit, editingItem, onCancel }) {
  const [form, setForm] = useState({
    product_name: editingItem?.product_name || '',
    category: editingItem?.category || '',
    quantity: editingItem?.quantity?.toString() || '',
    selling_price: editingItem?.selling_price?.toString() || '',
    cost_price: editingItem?.cost_price?.toString() || '',
    reorder_level: editingItem?.reorder_level?.toString() || '10',
    is_active: editingItem ? editingItem.is_active : true
  })
  const [errors, setErrors] = useState({})
  const [isSubmitting, setIsSubmitting] = useState(false)

  const categories = [
    'water-bottles-filled',
    'water-refills',
    'empty-bottles',
    'water-pumps',
    'accessories',
    'packages'
  ]

  const handleSubmit = async (e) => {
    e.preventDefault()
    const newErrors = {}

    const quantity = Number(form.quantity)
    const sellingPrice = Number(form.selling_price)
    const costPrice = form.cost_price.trim() === '' ? 0 : Number(form.cost_price)
    const reorderLevel = form.reorder_level.trim() === '' ? 10 : Number(form.reorder_level)

    if (!form.product_name.trim()) {
      newErrors.product_name = 'Product name is required'
    }

    if (!form.category) {
      newErrors.category = 'Category is required'
    }

    if (form.quantity.trim() === '' || !Number.isInteger(quantity) || quantity < 0) {
      newErrors.quantity = 'Enter a non-negative whole number'
    }

    if (form.selling_price.trim() === '' || !Number.isFinite(sellingPrice) || sellingPrice <= 0) {
      newErrors.selling_price = 'Enter a price greater than zero'
    }

    if (!Number.isFinite(costPrice) || costPrice < 0) {
      newErrors.cost_price = 'Enter a valid non-negative cost price'
    }

    if (!Number.isInteger(reorderLevel) || reorderLevel < 0) {
      newErrors.reorder_level = 'Enter a non-negative whole number'
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      return
    }

    setIsSubmitting(true)
    try {
      const saved = await onSubmit({
        ...form,
        product_name: form.product_name.trim(),
        quantity,
        selling_price: sellingPrice,
        cost_price: costPrice,
        reorder_level: reorderLevel
      })

      if (!saved) return

      setForm({
        product_name: '',
        category: '',
        quantity: '',
        selling_price: '',
        cost_price: '',
        reorder_level: '10',
        is_active: true
      })
      setErrors({})
    } catch (err) {
      console.error('Form submit error:', err)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="product_name">Product Name <span className="text-destructive">*</span></Label>
          <Input id="product_name" value={form.product_name} onChange={(e) => setForm({ ...form, product_name: e.target.value })} className={`rounded-xl ${errors.product_name ? 'border-destructive' : ''}`} placeholder="e.g., 20L Water Bottle" />
          {errors.product_name && <p className="text-xs text-destructive">{errors.product_name}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="category">Category <span className="text-destructive">*</span></Label>
          <Select value={form.category} onValueChange={(value) => setForm({ ...form, category: value })}>
            <SelectTrigger className={`rounded-xl ${errors.category ? 'border-destructive' : ''}`}>
              <SelectValue placeholder="Select category" />
            </SelectTrigger>
            <SelectContent>
              {categories.map(cat => (<SelectItem key={cat} value={cat}>{cat.replace(/-/g, ' ').toUpperCase()}</SelectItem>))}
            </SelectContent>
          </Select>
          {errors.category && <p className="text-xs text-destructive">{errors.category}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="quantity">Quantity <span className="text-destructive">*</span></Label>
          <Input id="quantity" type="number" min="0" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className={`rounded-xl ${errors.quantity ? 'border-destructive' : ''}`} placeholder="0" />
          {errors.quantity && <p className="text-xs text-destructive">{errors.quantity}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="selling_price">Selling Price (KES) <span className="text-destructive">*</span></Label>
          <Input id="selling_price" type="number" step="0.01" min="0" value={form.selling_price} onChange={(e) => setForm({ ...form, selling_price: e.target.value })} className={`rounded-xl ${errors.selling_price ? 'border-destructive' : ''}`} placeholder="0.00" />
          {errors.selling_price && <p className="text-xs text-destructive">{errors.selling_price}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cost_price">Cost Price (KES)</Label>
          <Input id="cost_price" type="number" step="0.01" min="0" value={form.cost_price} onChange={(e) => setForm({ ...form, cost_price: e.target.value })} className={`rounded-xl ${errors.cost_price ? 'border-destructive' : ''}`} placeholder="0.00" disabled />
          <p className="text-xs text-muted-foreground">Protected owner cost-price access is pending; existing cost prices are preserved and not overwritten.</p>
          {errors.cost_price && <p className="text-xs text-destructive">{errors.cost_price}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="reorder_level">Reorder Level</Label>
          <Input id="reorder_level" type="number" min="0" value={form.reorder_level} onChange={(e) => setForm({ ...form, reorder_level: e.target.value })} className={`rounded-xl ${errors.reorder_level ? 'border-destructive' : ''}`} placeholder="10" />
          {errors.reorder_level && <p className="text-xs text-destructive">{errors.reorder_level}</p>}
          <p className="text-xs text-muted-foreground">Alert when stock reaches this level</p>
        </div>
      </div>
      <div className="flex gap-3 pt-4">
        <Button type="submit" disabled={isSubmitting} className="btn-primary-gradient rounded-xl px-6">
          {isSubmitting ? (<><div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin mr-2" />Saving...</>) : (editingItem ? 'Update Product' : 'Add Product')}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting} className="rounded-xl px-6">Cancel</Button>
      </div>
    </form>
  )
}
