// What each person may do. The server enforces this list and the app hides what is not allowed.
// A name is "page.action". Every action needs its page's "view".
export const PAGES = [
  { id: 'dashboard', group: 'daily', actions: ['view'] },
  { id: 'sell', group: 'daily', actions: ['view', 'discount', 'price', 'debt'] },
  { id: 'sales', group: 'daily', actions: ['view', 'all', 'refund'] },
  { id: 'drawer', group: 'daily', actions: ['view', 'all'] },
  { id: 'customers', group: 'daily', actions: ['view', 'add', 'edit', 'delete', 'pay'] },
  { id: 'products', group: 'goods', actions: ['view', 'add', 'edit', 'delete', 'cost', 'labels', 'excel'] },
  { id: 'stock', group: 'goods', actions: ['view', 'count', 'receive'] },
  { id: 'suppliers', group: 'goods', actions: ['view', 'add', 'edit', 'delete'] },
  { id: 'expenses', group: 'money', actions: ['view', 'add', 'all'] },
  { id: 'reports', group: 'money', actions: ['view'] },
  { id: 'users', group: 'system', actions: ['view', 'add', 'edit'] },
  { id: 'settings', group: 'system', actions: ['view'] }
]
/** Actions that show money the shop keeps private, or change who can do what. */
export const SENSITIVE = ['products.cost', 'products.excel', 'reports.view', 'users.view', 'users.add', 'users.edit', 'settings.view', 'sales.refund', 'sell.price']
export const ALL = PAGES.flatMap(p => p.actions.map(a => `${p.id}.${a}`))
const pages = (...ids) => ALL.filter(x => ids.includes(x.split('.')[0]))

export const ROLES = {
  admin: { perms: ALL, max_discount: 100 },
  manager: { perms: ALL.filter(x => !/^(users|settings)\./.test(x)), max_discount: 30 },
  cashier: { perms: [...pages('sell'), 'sales.view', 'sales.all', 'drawer.view', 'customers.view', 'customers.add', 'customers.pay', 'expenses.view', 'expenses.add'], max_discount: 10 },
  stock: { perms: [...pages('products', 'stock', 'suppliers')].filter(x => x !== 'products.delete'), max_discount: 0 },
  accountant: { perms: ['dashboard.view', 'sales.view', 'sales.all', 'drawer.view', 'drawer.all', 'customers.view', 'customers.pay', 'products.view', 'products.cost', 'stock.view', 'suppliers.view', ...pages('expenses', 'reports')], max_discount: 0 }
}

/** Keeps known names only, in a fixed order, and drops actions whose page is closed. */
export function cleanPerms(list) {
  const want = new Set(Array.isArray(list) ? list : [])
  return ALL.filter(x => want.has(x) && want.has(x.split('.')[0] + '.view'))
}
/** can('page.action') for one person. With several names, any one of them is enough. */
export function makeCan(user) {
  const have = new Set(user?.perms || [])
  return (...names) => user?.role === 'admin' || names.some(n => have.has(n))
}
