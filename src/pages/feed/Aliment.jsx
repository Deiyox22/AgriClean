import { useMemo, useState } from 'react'
import {
  Plus, Wheat, PackageCheck, Truck, AlertTriangle, Gauge,
  Euro, CalendarClock, Boxes, ShoppingCart,
} from 'lucide-react'
import { differenceInDays } from 'date-fns'
import { useFeedStore } from '../../store/useFeedStore'
import { useClientStore } from '../../store/useClientStore'
import Card from '../../components/ui/Card'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import StatCard from '../../components/ui/StatCard'
import EmptyState from '../../components/ui/EmptyState'
import ConfirmModal from '../../components/ui/ConfirmModal'
import SearchInput from '../../components/ui/SearchInput'
import { formatCurrency, formatDate } from '../../utils/formatters'
import {
  FEED_TYPES, FEED_FORMS, FEED_PACKAGINGS, ORDER_STATUSES,
  getFeedTypeLabel, getFeedFormLabel, getFeedPackagingLabel,
  getFeedOrderLabel, getFeedOrderBadgeClass, isOrderPending,
  dailyConsumptionKg, autonomyDays, emptyDate, fillRate, siloAlertLevel,
  suggestedOrderKg, orderTotalHT, formatKg, formatAutonomy,
} from '../../utils/feed'
import { toast } from '../../store/useToastStore'

const TABS = [
  { key: 'stocks',    label: 'Stocks'    },
  { key: 'commandes', label: 'Commandes' },
  { key: 'catalogue', label: 'Catalogue' },
]

const inputCls = 'w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary'
const labelCls = 'block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1'
const btnGhost = 'flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
const btnMain  = 'flex-1 py-2.5 rounded-xl bg-primary text-white text-sm font-medium hover:bg-primary-light disabled:opacity-40'

const LEVEL_STYLES = {
  critique: { bar: 'bg-red-500',   text: 'text-red-600',   chip: 'bg-red-50 text-red-600'     },
  alerte:   { bar: 'bg-amber-500', text: 'text-amber-600', chip: 'bg-amber-50 text-amber-600' },
  ok:       { bar: 'bg-primary',   text: 'text-slate-500', chip: 'bg-slate-100 text-slate-500' },
}

const todayISO = () => new Date().toISOString().substring(0, 10)

// ── Formulaire silo ───────────────────────────────────────────────────────────

function SiloForm({ initial, products, clients, onSave, onClose }) {
  const [form, setForm] = useState(initial ?? {
    name: '', clientId: '', siteLabel: '', productId: '',
    capacityKg: 0, currentKg: 0, hensCount: 0, rationGPerHen: 120, alertDays: 7, notes: '',
  })
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const preview = {
    hensCount: Number(form.hensCount) || 0,
    rationGPerHen: Number(form.rationGPerHen) || 0,
    currentKg: Number(form.currentKg) || 0,
  }
  const daily = dailyConsumptionKg(preview)

  const submit = (e) => {
    e.preventDefault()
    onSave({
      ...form,
      clientId:      form.clientId ? Number(form.clientId) : null,
      productId:     form.productId ? Number(form.productId) : null,
      capacityKg:    Number(form.capacityKg) || 0,
      currentKg:     Number(form.currentKg) || 0,
      hensCount:     Number(form.hensCount) || 0,
      rationGPerHen: Number(form.rationGPerHen) || 0,
      alertDays:     Number(form.alertDays) || 7,
    })
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div><label className={labelCls}>Nom du silo *</label>
          <input required className={inputCls} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Silo bâtiment 1" />
        </div>
        <div><label className={labelCls}>Élevage</label>
          <select className={inputCls} value={form.clientId ?? ''} onChange={(e) => set('clientId', e.target.value)}>
            <option value="">Stock interne</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="sm:col-span-2"><label className={labelCls}>Site / bâtiment</label>
          <input className={inputCls} value={form.siteLabel ?? ''} onChange={(e) => set('siteLabel', e.target.value)} placeholder="Bâtiment ponte B1" />
        </div>
        <div className="sm:col-span-2"><label className={labelCls}>Aliment stocké</label>
          <select className={inputCls} value={form.productId ?? ''} onChange={(e) => set('productId', e.target.value)}>
            <option value="">Non défini</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div><label className={labelCls}>Capacité (kg)</label>
          <input type="number" min="0" step="10" className={inputCls} value={form.capacityKg} onChange={(e) => set('capacityKg', e.target.value)} />
        </div>
        <div><label className={labelCls}>Stock actuel (kg)</label>
          <input type="number" min="0" step="10" className={inputCls} value={form.currentKg} onChange={(e) => set('currentKg', e.target.value)} />
        </div>
        <div><label className={labelCls}>Nombre de poules</label>
          <input type="number" min="0" className={inputCls} value={form.hensCount} onChange={(e) => set('hensCount', e.target.value)} />
        </div>
        <div><label className={labelCls}>Ration (g / poule / jour)</label>
          <input type="number" min="0" step="1" className={inputCls} value={form.rationGPerHen} onChange={(e) => set('rationGPerHen', e.target.value)} />
        </div>
        <div><label className={labelCls}>Alerte à (jours d'autonomie)</label>
          <input type="number" min="1" className={inputCls} value={form.alertDays} onChange={(e) => set('alertDays', e.target.value)} />
        </div>
        <div><label className={labelCls}>Notes</label>
          <input className={inputCls} value={form.notes ?? ''} onChange={(e) => set('notes', e.target.value)} placeholder="Accès camion, horaires…" />
        </div>
      </div>

      {daily > 0 && (
        <p className="text-xs text-slate-500 bg-slate-50 dark:bg-slate-700/40 rounded-xl px-3 py-2">
          Consommation estimée : <span className="font-semibold">{formatKg(daily)} / jour</span>
          {preview.currentKg > 0 && <> · {formatAutonomy(autonomyDays({ ...preview, currentKg: preview.currentKg }))}</>}
        </p>
      )}

      <div className="flex gap-3 pt-2">
        <button type="button" onClick={onClose} className={btnGhost}>Annuler</button>
        <button type="submit" className={btnMain}>Enregistrer</button>
      </div>
    </form>
  )
}

// ── Formulaire relevé de niveau ───────────────────────────────────────────────

function ReadingForm({ silo, onSave, onClose }) {
  const [value, setValue] = useState(String(silo.currentKg ?? 0))
  const capacity = Number(silo.capacityKg) || 0
  const kg = Number(value) || 0

  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(kg) }} className="space-y-3">
      <div>
        <label className={labelCls}>Stock relevé (kg)</label>
        <input type="number" min="0" step="10" autoFocus className={inputCls} value={value} onChange={(e) => setValue(e.target.value)} />
      </div>
      {capacity > 0 && (
        <div className="flex gap-2">
          {[100, 75, 50, 25, 0].map((pct) => (
            <button key={pct} type="button" onClick={() => setValue(String(Math.round((capacity * pct) / 100)))}
              className="flex-1 py-2 rounded-xl border border-slate-200 dark:border-slate-600 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-primary hover:text-primary">
              {pct}%
            </button>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">
        {formatAutonomy(autonomyDays({ ...silo, currentKg: kg }))}
        {capacity > 0 && <> · {formatKg(kg)} / {formatKg(capacity)}</>}
      </p>
      <div className="flex gap-3 pt-2">
        <button type="button" onClick={onClose} className={btnGhost}>Annuler</button>
        <button type="submit" className={btnMain}>Enregistrer le relevé</button>
      </div>
    </form>
  )
}

// ── Formulaire commande ───────────────────────────────────────────────────────

function OrderForm({ initial, silos, products, clients, nextNumber, onSave, onClose }) {
  const [form, setForm] = useState(initial ?? {
    number: nextNumber, siloId: '', productId: '', supplier: '',
    quantityKg: 0, pricePerTon: 0, status: 'commandee',
    orderDate: todayISO(), expectedAt: '', notes: '',
  })
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  // Sélectionner un silo pré-remplit aliment, fournisseur, prix et quantité conseillée
  const pickSilo = (id) => {
    const silo = silos.find((s) => String(s.id) === String(id))
    setForm((f) => {
      const next = { ...f, siloId: id }
      if (!silo) return next
      const product = products.find((p) => p.id === silo.productId)
      if (silo.productId && !f.productId) next.productId = String(silo.productId)
      if (product) {
        if (!f.supplier)    next.supplier    = product.supplier ?? ''
        if (!Number(f.pricePerTon)) next.pricePerTon = product.pricePerTon ?? 0
      }
      if (!Number(f.quantityKg)) next.quantityKg = suggestedOrderKg(silo)
      return next
    })
  }

  const pickProduct = (id) => {
    const product = products.find((p) => String(p.id) === String(id))
    setForm((f) => ({
      ...f,
      productId: id,
      supplier:    product?.supplier ?? f.supplier,
      pricePerTon: product?.pricePerTon ?? f.pricePerTon,
    }))
  }

  const total = orderTotalHT({ quantityKg: form.quantityKg, pricePerTon: form.pricePerTon })
  const clientName = (silo) => silo?.clientId ? (clients.find((c) => c.id === silo.clientId)?.name ?? '') : 'Stock interne'

  const submit = (e) => {
    e.preventDefault()
    onSave({
      ...form,
      siloId:      form.siloId ? Number(form.siloId) : null,
      productId:   form.productId ? Number(form.productId) : null,
      quantityKg:  Number(form.quantityKg) || 0,
      pricePerTon: Number(form.pricePerTon) || 0,
      orderDate:   form.orderDate  || null,
      expectedAt:  form.expectedAt || null,
    })
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div><label className={labelCls}>Numéro</label>
          <input className={inputCls} value={form.number ?? ''} onChange={(e) => set('number', e.target.value)} />
        </div>
        <div><label className={labelCls}>Livrer vers</label>
          <select className={inputCls} value={form.siloId ?? ''} onChange={(e) => pickSilo(e.target.value)}>
            <option value="">Aucun silo</option>
            {silos.map((s) => <option key={s.id} value={s.id}>{s.name} — {clientName(s)}</option>)}
          </select>
        </div>
        <div><label className={labelCls}>Aliment</label>
          <select className={inputCls} value={form.productId ?? ''} onChange={(e) => pickProduct(e.target.value)}>
            <option value="">Non défini</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div><label className={labelCls}>Fournisseur</label>
          <input className={inputCls} value={form.supplier ?? ''} onChange={(e) => set('supplier', e.target.value)} />
        </div>
        <div><label className={labelCls}>Quantité (kg) *</label>
          <input required type="number" min="0" step="10" className={inputCls} value={form.quantityKg} onChange={(e) => set('quantityKg', e.target.value)} />
        </div>
        <div><label className={labelCls}>Prix (€ HT / tonne)</label>
          <input type="number" min="0" step="0.01" className={inputCls} value={form.pricePerTon} onChange={(e) => set('pricePerTon', e.target.value)} />
        </div>
        <div><label className={labelCls}>Date de commande</label>
          <input type="date" className={inputCls} value={form.orderDate?.substring(0, 10) ?? ''} onChange={(e) => set('orderDate', e.target.value)} />
        </div>
        <div><label className={labelCls}>Livraison prévue</label>
          <input type="date" className={inputCls} value={form.expectedAt?.substring(0, 10) ?? ''} onChange={(e) => set('expectedAt', e.target.value)} />
        </div>
        <div><label className={labelCls}>Statut</label>
          <select className={inputCls} value={form.status} onChange={(e) => set('status', e.target.value)}>
            {ORDER_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <div><label className={labelCls}>Notes</label>
          <input className={inputCls} value={form.notes ?? ''} onChange={(e) => set('notes', e.target.value)} placeholder="Créneau de livraison…" />
        </div>
      </div>

      <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-700/40 rounded-xl px-3 py-2.5">
        <span className="text-xs text-slate-500">Total HT</span>
        <span className="text-sm font-bold font-mono text-slate-900 dark:text-white">{formatCurrency(total)}</span>
      </div>

      <div className="flex gap-3 pt-2">
        <button type="button" onClick={onClose} className={btnGhost}>Annuler</button>
        <button type="submit" className={btnMain}>Enregistrer</button>
      </div>
    </form>
  )
}

// ── Formulaire produit ────────────────────────────────────────────────────────

function ProductForm({ initial, onSave, onClose }) {
  const [form, setForm] = useState(initial ?? {
    name: '', supplier: '', type: 'ponte', form: 'granule', packaging: 'vrac',
    reference: '', pricePerTon: 0, leadTimeDays: 3, notes: '',
  })
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const submit = (e) => {
    e.preventDefault()
    onSave({ ...form, pricePerTon: Number(form.pricePerTon) || 0, leadTimeDays: Number(form.leadTimeDays) || 0 })
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2"><label className={labelCls}>Nom de l'aliment *</label>
          <input required className={inputCls} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Aliment ponte granulé" />
        </div>
        <div><label className={labelCls}>Fournisseur</label>
          <input className={inputCls} value={form.supplier ?? ''} onChange={(e) => set('supplier', e.target.value)} />
        </div>
        <div><label className={labelCls}>Référence</label>
          <input className={inputCls} value={form.reference ?? ''} onChange={(e) => set('reference', e.target.value)} />
        </div>
        <div><label className={labelCls}>Type</label>
          <select className={inputCls} value={form.type} onChange={(e) => set('type', e.target.value)}>
            {FEED_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>
        <div><label className={labelCls}>Présentation</label>
          <select className={inputCls} value={form.form} onChange={(e) => set('form', e.target.value)}>
            {FEED_FORMS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </div>
        <div><label className={labelCls}>Conditionnement</label>
          <select className={inputCls} value={form.packaging} onChange={(e) => set('packaging', e.target.value)}>
            {FEED_PACKAGINGS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
        <div><label className={labelCls}>Prix (€ HT / tonne)</label>
          <input type="number" min="0" step="0.01" className={inputCls} value={form.pricePerTon} onChange={(e) => set('pricePerTon', e.target.value)} />
        </div>
        <div><label className={labelCls}>Délai fournisseur (jours)</label>
          <input type="number" min="0" className={inputCls} value={form.leadTimeDays} onChange={(e) => set('leadTimeDays', e.target.value)} />
        </div>
        <div><label className={labelCls}>Notes</label>
          <input className={inputCls} value={form.notes ?? ''} onChange={(e) => set('notes', e.target.value)} />
        </div>
      </div>
      <div className="flex gap-3 pt-2">
        <button type="button" onClick={onClose} className={btnGhost}>Annuler</button>
        <button type="submit" className={btnMain}>Enregistrer</button>
      </div>
    </form>
  )
}

// ── Carte silo ────────────────────────────────────────────────────────────────

function SiloCard({ silo, clientName, productName, pendingKg, onOrder, onReading, onEdit, onDelete }) {
  const level    = siloAlertLevel(silo)
  const styles   = LEVEL_STYLES[level]
  const days     = autonomyDays(silo)
  const daily    = dailyConsumptionKg(silo)
  const rate     = fillRate(silo)
  const empty    = emptyDate(silo)
  const capacity = Number(silo.capacityKg) || 0

  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${level === 'ok' ? 'bg-slate-100 dark:bg-slate-700' : styles.chip}`}>
          <Wheat size={20} className={level === 'ok' ? 'text-slate-500' : styles.text} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-semibold text-slate-900 dark:text-white">{silo.name}</p>
            {level !== 'ok' && (
              <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${styles.chip}`}>
                <AlertTriangle size={11} className={level === 'critique' ? 'animate-pulse' : ''} />
                {days <= 0 ? 'Silo vide' : `Réappro sous ${days} j`}
              </span>
            )}
            {pendingKg > 0 && (
              <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-600">
                <Truck size={11} /> {formatKg(pendingKg)} en route
              </span>
            )}
          </div>

          <p className="text-xs text-slate-500 truncate">
            {clientName}{silo.siteLabel ? ` · ${silo.siteLabel}` : ''}{productName ? ` · ${productName}` : ''}
          </p>

          {/* Jauge de remplissage */}
          <div className="mt-2.5">
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
              <div className={`h-full rounded-full transition-all ${styles.bar}`} style={{ width: `${capacity > 0 ? rate : 0}%` }} />
            </div>
            <div className="flex items-center justify-between mt-1.5 text-xs text-slate-500">
              <span className="font-mono">
                {formatKg(silo.currentKg)}{capacity > 0 && <> / {formatKg(capacity)}</>}
              </span>
              <span className={styles.text}>{formatAutonomy(days)}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 mt-2 flex-wrap text-xs text-slate-400">
            {Number(silo.hensCount) > 0 && <span>{Number(silo.hensCount).toLocaleString('fr-FR')} poules</span>}
            {daily > 0 && <span>{formatKg(daily)} / jour</span>}
            {empty && days !== null && <span>Vide le {formatDate(empty)}</span>}
            {silo.lastReadingAt && <span>Relevé du {formatDate(silo.lastReadingAt)}</span>}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 mt-3 pt-3 border-t border-slate-100 dark:border-slate-700 flex-wrap">
        <button onClick={onOrder}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-light">
          <ShoppingCart size={12} /> Commander
        </button>
        <button onClick={onReading}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-primary hover:text-primary">
          <Gauge size={12} /> Relevé
        </button>
        <button onClick={onEdit} className="ml-auto text-xs text-primary hover:underline">Modifier</button>
        <button onClick={onDelete} className="text-xs text-red-500 hover:underline">Suppr.</button>
      </div>
    </Card>
  )
}

// ── Carte commande ────────────────────────────────────────────────────────────

function OrderCard({ order, siloName, productName, onReceive, onEdit, onDelete }) {
  const total = orderTotalHT(order)
  const lateDays = order.expectedAt && isOrderPending(order)
    ? differenceInDays(new Date(), new Date(order.expectedAt))
    : 0

  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-700 flex items-center justify-center shrink-0">
          <PackageCheck size={20} className="text-slate-500" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-semibold text-slate-900 dark:text-white">{order.number ?? 'Commande'}</p>
            <Badge className={getFeedOrderBadgeClass(order.status)}>{getFeedOrderLabel(order.status)}</Badge>
            {lateDays > 0 && (
              <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-red-50 text-red-600">
                <AlertTriangle size={11} /> Retard de {lateDays} j
              </span>
            )}
          </div>

          <p className="text-xs text-slate-500 truncate">
            {productName ?? 'Aliment non défini'}{order.supplier ? ` · ${order.supplier}` : ''}{siloName ? ` → ${siloName}` : ''}
          </p>

          <div className="flex items-center gap-3 mt-2 flex-wrap text-xs text-slate-400">
            <span className="font-mono text-slate-600 dark:text-slate-300">{formatKg(order.quantityKg)}</span>
            <span className="font-mono text-slate-600 dark:text-slate-300">{formatCurrency(total)} HT</span>
            {order.orderDate && <span>Commandée le {formatDate(order.orderDate)}</span>}
            {order.expectedAt && order.status !== 'livree' && <span>Prévue le {formatDate(order.expectedAt)}</span>}
            {order.deliveredAt && <span>Livrée le {formatDate(order.deliveredAt)} ({formatKg(order.deliveredKg)})</span>}
          </div>

          {order.notes && <p className="text-xs text-slate-400 mt-1 truncate">{order.notes}</p>}
        </div>
      </div>

      <div className="flex items-center gap-2 mt-3 pt-3 border-t border-slate-100 dark:border-slate-700 flex-wrap">
        {isOrderPending(order) && (
          <button onClick={onReceive}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-light">
            <PackageCheck size={12} /> Réceptionner
          </button>
        )}
        <button onClick={onEdit} className="ml-auto text-xs text-primary hover:underline">Modifier</button>
        <button onClick={onDelete} className="text-xs text-red-500 hover:underline">Suppr.</button>
      </div>
    </Card>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function Aliment() {
  const products = useFeedStore((s) => s.products)
  const silos    = useFeedStore((s) => s.silos)
  const orders   = useFeedStore((s) => s.orders)
  const clients  = useClientStore((s) => s.clients)

  const addSilo       = useFeedStore((s) => s.addSilo)
  const updateSilo    = useFeedStore((s) => s.updateSilo)
  const removeSilo    = useFeedStore((s) => s.removeSilo)
  const recordReading = useFeedStore((s) => s.recordReading)
  const addOrder      = useFeedStore((s) => s.addOrder)
  const updateOrder   = useFeedStore((s) => s.updateOrder)
  const removeOrder   = useFeedStore((s) => s.removeOrder)
  const receiveOrder  = useFeedStore((s) => s.receiveOrder)
  const addProduct    = useFeedStore((s) => s.addProduct)
  const updateProduct = useFeedStore((s) => s.updateProduct)
  const removeProduct = useFeedStore((s) => s.removeProduct)
  const nextNumber    = useFeedStore((s) => s.nextOrderNumber)

  const [tab, setTab]         = useState('stocks')
  const [search, setSearch]   = useState('')
  const [statusFilter, setStatusFilter] = useState('tous')
  const [modal, setModal]     = useState(null)   // { type, data }
  const [confirm, setConfirm] = useState(null)   // { title, message, onConfirm }

  const clientName  = (id) => id ? (clients.find((c) => c.id === id)?.name ?? 'Élevage supprimé') : 'Stock interne'
  const productName = (id) => products.find((p) => p.id === id)?.name ?? null
  const siloName    = (id) => silos.find((s) => s.id === id)?.name ?? null

  // Quantité déjà commandée mais pas encore livrée, par silo
  const pendingBySilo = useMemo(() => {
    const map = {}
    orders.filter(isOrderPending).forEach((o) => {
      if (!o.siloId) return
      map[o.siloId] = (map[o.siloId] ?? 0) + (Number(o.quantityKg) || 0)
    })
    return map
  }, [orders])

  const lowSilos    = useMemo(() => silos.filter((s) => siloAlertLevel(s) !== 'ok'), [silos])
  const totalStock  = useMemo(() => silos.reduce((sum, s) => sum + (Number(s.currentKg) || 0), 0), [silos])
  const pendingOrders = useMemo(() => orders.filter(isOrderPending), [orders])
  const spend30d = useMemo(() => {
    const from = new Date(); from.setDate(from.getDate() - 30)
    return orders
      .filter((o) => o.status !== 'annulee' && o.orderDate && new Date(o.orderDate) >= from)
      .reduce((sum, o) => sum + orderTotalHT(o), 0)
  }, [orders])

  const filteredSilos = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = q
      ? silos.filter((s) => [s.name, s.siteLabel, clientName(s.clientId), productName(s.productId)]
          .filter(Boolean).some((v) => v.toLowerCase().includes(q)))
      : silos
    // Les silos les plus urgents en premier
    return [...list].sort((a, b) => (autonomyDays(a) ?? 9999) - (autonomyDays(b) ?? 9999))
  }, [silos, search, clients, products])

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase()
    return orders
      .filter((o) => statusFilter === 'tous' || o.status === statusFilter)
      .filter((o) => !q || [o.number, o.supplier, productName(o.productId), siloName(o.siloId)]
        .filter(Boolean).some((v) => v.toLowerCase().includes(q)))
  }, [orders, search, statusFilter, products, silos])

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q
      ? products.filter((p) => [p.name, p.supplier, p.reference].filter(Boolean).some((v) => v.toLowerCase().includes(q)))
      : products
  }, [products, search])

  // ── Actions ─────────────────────────────────────────────────────────────────

  const handleSaveSilo = async (data) => {
    if (modal.data) await updateSilo(modal.data.id, data)
    else await addSilo(data)
    setModal(null)
    toast.success(modal.data ? 'Silo mis à jour' : 'Silo ajouté')
  }

  const handleSaveReading = async (kg) => {
    await recordReading(modal.data.id, kg)
    setModal(null)
    toast.success('Relevé enregistré')
  }

  const handleSaveOrder = async (data) => {
    if (modal.data) await updateOrder(modal.data.id, data)
    else await addOrder(data)
    setModal(null)
    toast.success(modal.data ? 'Commande mise à jour' : 'Commande enregistrée')
  }

  const handleSaveProduct = async (data) => {
    if (modal.data) await updateProduct(modal.data.id, data)
    else await addProduct(data)
    setModal(null)
    toast.success(modal.data ? 'Aliment mis à jour' : 'Aliment ajouté')
  }

  const handleReceive = (order) => setConfirm({
    title: 'Réceptionner la livraison ?',
    message: `${formatKg(order.quantityKg)} seront ajoutés au stock${order.siloId ? ` de ${siloName(order.siloId)}` : ''}.`,
    confirmLabel: 'Réceptionner',
    variant: 'warning',
    onConfirm: async () => {
      await receiveOrder(order.id)
      setConfirm(null)
      toast.success('Livraison réceptionnée, stock mis à jour')
    },
  })

  const openOrderForSilo = (silo) => setModal({
    type: 'order',
    prefill: silo,
  })

  // Commande pré-remplie depuis un silo
  const orderInitialFromSilo = (silo) => {
    const product = products.find((p) => p.id === silo.productId)
    return {
      number: nextNumber(),
      siloId: String(silo.id),
      productId: silo.productId ? String(silo.productId) : '',
      supplier: product?.supplier ?? '',
      quantityKg: suggestedOrderKg(silo),
      pricePerTon: product?.pricePerTon ?? 0,
      status: 'commandee',
      orderDate: todayISO(),
      expectedAt: '',
      notes: '',
    }
  }

  // ── Rendu ───────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Aliment poule</h1>
        <p className="text-xs text-slate-400 mt-0.5">Suivi des silos et commandes de réapprovisionnement</p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Silos en alerte" value={lowSilos.length} icon={AlertTriangle} color={lowSilos.length > 0 ? 'red' : 'green'}
          sub={lowSilos.length > 0 ? 'Réappro à lancer' : 'Tous les silos sont OK'} />
        <StatCard label="Stock total" value={formatKg(totalStock)} icon={Boxes} color="primary"
          sub={`${silos.length} silo${silos.length > 1 ? 's' : ''} suivi${silos.length > 1 ? 's' : ''}`} />
        <StatCard label="Commandes en cours" value={pendingOrders.length} icon={Truck} color="blue"
          sub={formatKg(pendingOrders.reduce((s, o) => s + (Number(o.quantityKg) || 0), 0))} />
        <StatCard label="Dépense 30 j" value={formatCurrency(spend30d)} icon={Euro} color="accent" sub="HT commandé" />
      </div>

      {/* Tabs + action */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-1 border-b border-slate-100 dark:border-slate-700 overflow-x-auto">
          {TABS.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px whitespace-nowrap ${tab === t.key ? 'border-primary text-primary' : 'border-transparent text-slate-500'}`}>
              {t.label}
              {t.key === 'stocks'    && lowSilos.length > 0 && <span className="ml-1.5 text-[10px] font-bold bg-red-500 text-white px-1.5 py-0.5 rounded-full">{lowSilos.length}</span>}
              {t.key === 'commandes' && pendingOrders.length > 0 && <span className="ml-1.5 text-[10px] font-bold bg-blue-500 text-white px-1.5 py-0.5 rounded-full">{pendingOrders.length}</span>}
            </button>
          ))}
        </div>
        <button
          onClick={() => setModal({ type: tab === 'stocks' ? 'silo' : tab === 'commandes' ? 'order' : 'product' })}
          className="flex items-center gap-1.5 px-4 py-2.5 bg-primary text-white rounded-xl text-sm font-medium hover:bg-primary-light min-h-[44px] shrink-0">
          <Plus size={16} />
          <span className="hidden sm:inline">{tab === 'stocks' ? 'Silo' : tab === 'commandes' ? 'Commande' : 'Aliment'}</span>
        </button>
      </div>

      {/* Recherche + filtre statut */}
      <div className="flex gap-2">
        <div className="flex-1">
          <SearchInput value={search} onChange={setSearch}
            placeholder={tab === 'commandes' ? 'Rechercher une commande…' : tab === 'catalogue' ? 'Rechercher un aliment…' : 'Rechercher un silo…'} />
        </div>
        {tab === 'commandes' && (
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200">
            <option value="tous">Tous les statuts</option>
            {ORDER_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        )}
      </div>

      {/* ── Onglet Stocks ─────────────────────────────────────────────────── */}
      {tab === 'stocks' && (
        filteredSilos.length === 0 ? (
          <EmptyState icon={Wheat} title="Aucun silo suivi"
            description="Ajoutez un silo pour suivre son niveau, son autonomie et déclencher les commandes d'aliment."
            action={<button onClick={() => setModal({ type: 'silo' })} className="px-4 py-2.5 bg-primary text-white rounded-xl text-sm font-medium hover:bg-primary-light">Ajouter un silo</button>} />
        ) : (
          <div className="space-y-3">
            {filteredSilos.map((s) => (
              <SiloCard key={s.id} silo={s}
                clientName={clientName(s.clientId)}
                productName={productName(s.productId)}
                pendingKg={pendingBySilo[s.id] ?? 0}
                onOrder={() => openOrderForSilo(s)}
                onReading={() => setModal({ type: 'reading', data: s })}
                onEdit={() => setModal({ type: 'silo', data: s })}
                onDelete={() => setConfirm({
                  title: 'Supprimer ce silo ?',
                  message: `${s.name} et son suivi de niveau seront supprimés.`,
                  onConfirm: async () => { await removeSilo(s.id); setConfirm(null); toast.success('Silo supprimé') },
                })} />
            ))}
          </div>
        )
      )}

      {/* ── Onglet Commandes ──────────────────────────────────────────────── */}
      {tab === 'commandes' && (
        filteredOrders.length === 0 ? (
          <EmptyState icon={PackageCheck} title="Aucune commande"
            description="Enregistrez une commande d'aliment pour suivre la livraison et l'entrée en stock."
            action={<button onClick={() => setModal({ type: 'order' })} className="px-4 py-2.5 bg-primary text-white rounded-xl text-sm font-medium hover:bg-primary-light">Nouvelle commande</button>} />
        ) : (
          <div className="space-y-3">
            {filteredOrders.map((o) => (
              <OrderCard key={o.id} order={o}
                siloName={siloName(o.siloId)}
                productName={productName(o.productId)}
                onReceive={() => handleReceive(o)}
                onEdit={() => setModal({ type: 'order', data: o })}
                onDelete={() => setConfirm({
                  title: 'Supprimer cette commande ?',
                  message: `${o.number ?? 'La commande'} sera définitivement supprimée.`,
                  onConfirm: async () => { await removeOrder(o.id); setConfirm(null); toast.success('Commande supprimée') },
                })} />
            ))}
          </div>
        )
      )}

      {/* ── Onglet Catalogue ──────────────────────────────────────────────── */}
      {tab === 'catalogue' && (
        filteredProducts.length === 0 ? (
          <EmptyState icon={Boxes} title="Catalogue vide"
            description="Référencez vos aliments et leurs tarifs pour pré-remplir les commandes."
            action={<button onClick={() => setModal({ type: 'product' })} className="px-4 py-2.5 bg-primary text-white rounded-xl text-sm font-medium hover:bg-primary-light">Ajouter un aliment</button>} />
        ) : (
          <div className="space-y-3">
            {filteredProducts.map((p) => (
              <Card key={p.id} className="p-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center shrink-0">
                    <Wheat size={20} className="text-amber-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-slate-900 dark:text-white">{p.name}</p>
                      <Badge className="bg-amber-100 text-amber-800">{getFeedTypeLabel(p.type)}</Badge>
                    </div>
                    <p className="text-xs text-slate-500">
                      {getFeedFormLabel(p.form)} · {getFeedPackagingLabel(p.packaging)}
                      {p.supplier ? ` · ${p.supplier}` : ''}{p.reference ? ` · réf. ${p.reference}` : ''}
                    </p>
                    <div className="flex items-center gap-3 mt-2 flex-wrap text-xs text-slate-400">
                      <span className="font-mono text-slate-600 dark:text-slate-300">{formatCurrency(p.pricePerTon)} / t</span>
                      {Number(p.leadTimeDays) > 0 && (
                        <span className="flex items-center gap-1"><CalendarClock size={11} /> Livré sous {p.leadTimeDays} j</span>
                      )}
                      {p.notes && <span className="truncate">{p.notes}</span>}
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button onClick={() => setModal({ type: 'product', data: p })} className="text-xs text-primary hover:underline">Modifier</button>
                    <button onClick={() => setConfirm({
                      title: 'Supprimer cet aliment ?',
                      message: `${p.name} sera retiré du catalogue.`,
                      onConfirm: async () => { await removeProduct(p.id); setConfirm(null); toast.success('Aliment supprimé') },
                    })} className="text-xs text-red-500 hover:underline">Suppr.</button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )
      )}

      {/* ── Modales ───────────────────────────────────────────────────────── */}
      <Modal open={modal?.type === 'silo'} onClose={() => setModal(null)}
        title={modal?.data ? 'Modifier le silo' : 'Nouveau silo'}>
        {modal?.type === 'silo' && (
          <SiloForm initial={modal.data} products={products} clients={clients}
            onSave={handleSaveSilo} onClose={() => setModal(null)} />
        )}
      </Modal>

      <Modal open={modal?.type === 'reading'} onClose={() => setModal(null)}
        title={`Relevé — ${modal?.data?.name ?? ''}`} size="sm">
        {modal?.type === 'reading' && (
          <ReadingForm silo={modal.data} onSave={handleSaveReading} onClose={() => setModal(null)} />
        )}
      </Modal>

      <Modal open={modal?.type === 'order'} onClose={() => setModal(null)}
        title={modal?.data ? 'Modifier la commande' : 'Nouvelle commande'}>
        {modal?.type === 'order' && (
          <OrderForm
            initial={modal.data ?? (modal.prefill ? orderInitialFromSilo(modal.prefill) : null)}
            silos={silos} products={products} clients={clients} nextNumber={nextNumber()}
            onSave={handleSaveOrder} onClose={() => setModal(null)} />
        )}
      </Modal>

      <Modal open={modal?.type === 'product'} onClose={() => setModal(null)}
        title={modal?.data ? "Modifier l'aliment" : 'Nouvel aliment'}>
        {modal?.type === 'product' && (
          <ProductForm initial={modal.data} onSave={handleSaveProduct} onClose={() => setModal(null)} />
        )}
      </Modal>

      {confirm && (
        <ConfirmModal
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.confirmLabel ?? 'Supprimer'}
          variant={confirm.variant ?? 'danger'}
          onConfirm={confirm.onConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  )
}
