import { create } from 'zustand'
import { supabase, toDb, fromDb } from '../lib/supabase'

// Numérotation des commandes : ALI-<année>-<séquence sur 3 chiffres>
function nextOrderNumber(orders) {
  const year   = new Date().getFullYear()
  const prefix = `ALI-${year}-`
  const last = orders
    .filter((o) => typeof o.number === 'string' && o.number.startsWith(prefix))
    .map((o) => parseInt(o.number.slice(prefix.length), 10))
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => b - a)[0] ?? 0
  return `${prefix}${String(last + 1).padStart(3, '0')}`
}

export const useFeedStore = create((set, get) => ({
  products: [],
  silos: [],
  orders: [],
  loading: false,

  load: async () => {
    set({ loading: true })
    try {
      const [products, silos, orders] = await Promise.all([
        supabase.from('feed_products').select('*').order('name'),
        supabase.from('feed_silos').select('*').order('name'),
        supabase.from('feed_orders').select('*').order('created_at', { ascending: false }),
      ])
      if (products.error) throw products.error
      if (silos.error)    throw silos.error
      if (orders.error)   throw orders.error
      set({
        products: (products.data || []).map(fromDb),
        silos:    (silos.data    || []).map(fromDb),
        orders:   (orders.data   || []).map(fromDb),
      })
    } finally {
      set({ loading: false })
    }
  },

  // ── Catalogue produits ──────────────────────────────────────────────────────

  addProduct: async (product) => {
    const { data, error } = await supabase
      .from('feed_products')
      .insert(toDb({ ...product, createdAt: new Date().toISOString() }))
      .select().single()
    if (error) throw error
    const item = fromDb(data)
    set((s) => ({ products: [...s.products, item].sort((a, b) => a.name.localeCompare(b.name)) }))
    return item.id
  },

  updateProduct: async (id, changes) => {
    const { error } = await supabase.from('feed_products').update(toDb(changes)).eq('id', id)
    if (error) throw error
    set((s) => ({ products: s.products.map((p) => (p.id === id ? { ...p, ...changes } : p)) }))
  },

  removeProduct: async (id) => {
    const { error } = await supabase.from('feed_products').delete().eq('id', id)
    if (error) throw error
    set((s) => ({ products: s.products.filter((p) => p.id !== id) }))
  },

  // ── Silos / points de stock ─────────────────────────────────────────────────

  addSilo: async (silo) => {
    const { data, error } = await supabase
      .from('feed_silos')
      .insert(toDb({ ...silo, createdAt: new Date().toISOString() }))
      .select().single()
    if (error) throw error
    const item = fromDb(data)
    set((s) => ({ silos: [...s.silos, item].sort((a, b) => a.name.localeCompare(b.name)) }))
    return item.id
  },

  updateSilo: async (id, changes) => {
    const { error } = await supabase.from('feed_silos').update(toDb(changes)).eq('id', id)
    if (error) throw error
    set((s) => ({ silos: s.silos.map((x) => (x.id === id ? { ...x, ...changes } : x)) }))
  },

  removeSilo: async (id) => {
    const { error } = await supabase.from('feed_silos').delete().eq('id', id)
    if (error) throw error
    set((s) => ({ silos: s.silos.filter((x) => x.id !== id) }))
  },

  // Relevé de niveau : met à jour le stock courant et l'horodatage du relevé
  recordReading: async (id, currentKg) => {
    const changes = { currentKg: Number(currentKg) || 0, lastReadingAt: new Date().toISOString() }
    await get().updateSilo(id, changes)
  },

  // ── Commandes ───────────────────────────────────────────────────────────────

  addOrder: async (order) => {
    const payload = {
      ...order,
      number: order.number || nextOrderNumber(get().orders),
      createdAt: new Date().toISOString(),
    }
    const { data, error } = await supabase.from('feed_orders').insert(toDb(payload)).select().single()
    if (error) throw error
    const item = fromDb(data)
    set((s) => ({ orders: [item, ...s.orders] }))
    return item.id
  },

  updateOrder: async (id, changes) => {
    const { error } = await supabase.from('feed_orders').update(toDb(changes)).eq('id', id)
    if (error) throw error
    set((s) => ({ orders: s.orders.map((o) => (o.id === id ? { ...o, ...changes } : o)) }))
  },

  removeOrder: async (id) => {
    const { error } = await supabase.from('feed_orders').delete().eq('id', id)
    if (error) throw error
    set((s) => ({ orders: s.orders.filter((o) => o.id !== id) }))
  },

  // Réception : passe la commande en « livrée » et ajoute la quantité au silo
  receiveOrder: async (id, deliveredKg) => {
    const order = get().orders.find((o) => o.id === id)
    if (!order) throw new Error('Commande introuvable')
    const kg = Number(deliveredKg ?? order.quantityKg) || 0
    await get().updateOrder(id, {
      status: 'livree',
      deliveredKg: kg,
      deliveredAt: new Date().toISOString(),
    })
    if (order.siloId) {
      const silo = get().silos.find((s) => s.id === order.siloId)
      if (silo) {
        const capacity = Number(silo.capacityKg) || 0
        const filled   = (Number(silo.currentKg) || 0) + kg
        await get().recordReading(silo.id, capacity > 0 ? Math.min(filled, capacity) : filled)
      }
    }
  },

  getProductById: (id) => get().products.find((p) => p.id === id),
  getSiloById:    (id) => get().silos.find((s) => s.id === id),
  getOrderById:   (id) => get().orders.find((o) => o.id === id),
  nextOrderNumber: () => nextOrderNumber(get().orders),
}))
