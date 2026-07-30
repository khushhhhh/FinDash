"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutGrid,
  Wallet,
  ArrowLeftRight,
  Tag,
  Settings,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const routes = [
  { href: "/", label: "Dashboard", icon: LayoutGrid },
  { href: "/accounts", label: "Accounts", icon: Wallet },
  { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { href: "/categories", label: "Categories", icon: Tag },
  { href: "/settings", label: "Settings", icon: Settings },
];

export const Sidebar = () => {
  const pathname = usePathname();

  return (
    <aside className="hidden lg:flex flex-col w-64 shrink-0 h-screen sticky top-0 border-r bg-background px-4 py-6">
      <Link href="/" className="flex items-center gap-x-2.5 px-2 mb-8">
        <div className="flex items-center justify-center size-9 rounded-full bg-primary text-primary-foreground font-semibold shrink-0">
          F
        </div>
        <div className="min-w-0">
          <p className="font-semibold leading-tight truncate">FinDash</p>
          <p className="text-xs text-muted-foreground leading-tight truncate">
            Personal finance
          </p>
        </div>
      </Link>

      <nav className="flex flex-col gap-y-1">
        {routes.map(({ href, label, icon: Icon }) => {
          const isActive = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Button
              key={href}
              asChild
              variant="ghost"
              className={cn(
                "justify-start gap-x-3 px-3 h-10 font-normal",
                isActive
                  ? "bg-secondary text-secondary-foreground font-medium"
                  : "text-muted-foreground",
              )}
            >
              <Link href={href}>
                <Icon className="size-4 shrink-0" />
                {label}
              </Link>
            </Button>
          );
        })}
      </nav>

      <div className="mt-auto rounded-lg border bg-secondary/40 p-4 space-y-3">
        <div>
          <p className="text-sm font-medium">Pro plan</p>
          <p className="text-xs text-muted-foreground mt-1">
            Unlimited accounts, receipt scanning and 7-year history.
          </p>
        </div>
        <Button asChild size="sm" className="w-full">
          <Link href="/settings">Manage billing</Link>
        </Button>
      </div>
    </aside>
  );
};
