// Path helpers shared by the server navigation model and the client shell.

export type NavEntry = { href: string; label: string; group: string; railHidden?: boolean };
export type Crumb = { label: string; href?: string };

/** The most specific entry that owns a path. */
export function activeItem<T extends { href: string }>(items: T[], path: string): T | undefined {
  return items
    .filter((item) => path === item.href || (item.href !== "/" && path.startsWith(`${item.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];
}

export function breadcrumbs(items: NavEntry[], path: string): Crumb[] {
  const item = activeItem(items, path);
  if (!item) return [{ label: "Dashboard", href: "/" }];
  const crumbs: Crumb[] = [];
  const siblings = items.filter((entry) => entry.group === item.group && !entry.railHidden);
  if (item.group !== item.label && siblings.length > 1) crumbs.push({ label: item.group });
  crumbs.push({ label: item.label, href: item.href });
  if (path !== item.href) crumbs.push({ label: "Record" });
  return crumbs;
}
