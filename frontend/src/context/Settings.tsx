import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, type Category, type SiteSettings } from '@shared';
import { getCategories, getSettings } from '@/lib/catalog';

interface SiteData { settings: SiteSettings; categories: Category[]; loaded: boolean }
const Ctx = createContext<SiteData>({ settings: DEFAULT_SETTINGS, categories: [], loaded: false });

export function SiteProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<SiteData>({ settings: DEFAULT_SETTINGS, categories: [], loaded: false });
  useEffect(() => {
    Promise.all([getSettings(), getCategories().catch(() => [])]).then(([settings, categories]) => setData({ settings, categories, loaded: true }));
  }, []);
  return <Ctx.Provider value={data}>{children}</Ctx.Provider>;
}
export const useSite = () => useContext(Ctx);
export const subcategoriesOf = (cats: Category[], gender: string) => cats.filter((c) => c.parentId === gender);
