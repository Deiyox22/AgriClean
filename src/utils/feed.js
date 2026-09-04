import { addDays } from 'date-fns'

// ── Référentiels ──────────────────────────────────────────────────────────────

export const FEED_TYPES = [
  { value: 'demarrage',  label: 'Démarrage'   },
  { value: 'croissance', label: 'Croissance'  },
  { value: 'ponte',      label: 'Ponte'       },
  { value: 'finition',   label: 'Finition'    },
  { value: 'complement', label: 'Complément'  },
]

export const FEED_FORMS = [
  { value: 'granule', label: 'Granulé' },
  { value: 'miette',  label: 'Miette'  },
  { value: 'farine',  label: 'Farine'  },
]

export const FEED_PACKAGINGS = [
  { value: 'vrac',    label: 'Vrac'          },
  { value: 'sac_25',  label: 'Sac 25 kg'     },
  { value: 'big_bag', label: 'Big bag 500 kg' },
]

export const ORDER_STATUSES = [
  { value: 'brouillon', label: 'Brouillon' },
  { value: 'commandee', label: 'Commandée' },
  { value: 'confirmee', label: 'Confirmée' },
  { value: 'livree',    label: 'Livrée'    },
  { value: 'annulee',   label: 'Annulée'   },
]

const labelOf = (list, value) => list.find((x) => x.value === value)?.label ?? value

export const getFeedTypeLabel      = (v) => labelOf(FEED_TYPES, v)
export const getFeedFormLabel      = (v) => labelOf(FEED_FORMS, v)
export const getFeedPackagingLabel = (v) => labelOf(FEED_PACKAGINGS, v)
export const getFeedOrderLabel     = (v) => labelOf(ORDER_STATUSES, v)

export const getFeedOrderBadgeClass = (status) => ({
  brouillon: 'bg-slate-100 text-slate-600',
  commandee: 'bg-blue-100 text-blue-700',
  confirmee: 'bg-indigo-100 text-indigo-700',
  livree:    'bg-green-100 text-green-700',
  annulee:   'bg-red-100 text-red-700',
}[status] ?? 'bg-gray-100 text-gray-700')

// Une commande encore attendue (ni livrée ni annulée)
export const isOrderPending = (o) => ['brouillon', 'commandee', 'confirmee'].includes(o.status)

// ── Calculs silo ──────────────────────────────────────────────────────────────

// Consommation journalière en kg : nb de poules × ration (g) ÷ 1000
export function dailyConsumptionKg(silo) {
  const hens   = Number(silo?.hensCount) || 0
  const ration = Number(silo?.rationGPerHen) || 0
  return (hens * ration) / 1000
}

// Jours d'autonomie restants (null si la consommation n'est pas renseignée)
export function autonomyDays(silo) {
  const daily = dailyConsumptionKg(silo)
  if (daily <= 0) return null
  return Math.floor((Number(silo?.currentKg) || 0) / daily)
}

// Date estimée de silo vide
export function emptyDate(silo) {
  const days = autonomyDays(silo)
  return days === null ? null : addDays(new Date(), days)
}

// Taux de remplissage en % (0 si capacité inconnue)
export function fillRate(silo) {
  const cap = Number(silo?.capacityKg) || 0
  if (cap <= 0) return 0
  return Math.min(100, Math.round(((Number(silo?.currentKg) || 0) / cap) * 100))
}

// Niveau d'alerte : 'critique' (autonomie ≤ seuil ÷ 2), 'alerte' (≤ seuil), sinon 'ok'
export function siloAlertLevel(silo) {
  const days = autonomyDays(silo)
  if (days === null) return 'ok'
  const threshold = Number(silo?.alertDays) || 7
  if (days <= Math.ceil(threshold / 2)) return 'critique'
  if (days <= threshold) return 'alerte'
  return 'ok'
}

export const isSiloLow = (silo) => siloAlertLevel(silo) !== 'ok'

// Quantité de réappro conseillée : de quoi remplir le silo, arrondi aux 100 kg
export function suggestedOrderKg(silo) {
  const cap     = Number(silo?.capacityKg) || 0
  const current = Number(silo?.currentKg) || 0
  const missing = cap - current
  if (missing <= 0) return 0
  return Math.max(100, Math.round(missing / 100) * 100)
}

// ── Calculs commande ──────────────────────────────────────────────────────────

// Total HT d'une commande : quantité (kg) ÷ 1000 × prix à la tonne
export function orderTotalHT(order) {
  const kg   = Number(order?.quantityKg) || 0
  const cost = Number(order?.pricePerTon) || 0
  return (kg / 1000) * cost
}

// ── Formatage ─────────────────────────────────────────────────────────────────

export function formatKg(kg) {
  const value = Number(kg) || 0
  if (Math.abs(value) >= 1000) {
    return `${(value / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} t`
  }
  return `${value.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} kg`
}

export function formatAutonomy(days) {
  if (days === null) return 'Autonomie inconnue'
  if (days <= 0) return 'Silo vide'
  return `${days} j d'autonomie`
}
