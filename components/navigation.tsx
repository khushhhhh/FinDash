"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet";

const routes = [
  {
    href: "/",
    label: "Dashboard",
  },
  {
    href: "/accounts",
    label: "Accounts",
  },
  {
    href: "/transactions",
    label: "Transactions",
  },
  {
    href: "/categories",
    label: "Categories",
  },
  {
    href: "/settings",
    label: "Settings",
  },
];

// Mobile-only nav trigger — on desktop, Sidebar (components/sidebar.tsx) is
// the persistent nav and this component renders nothing.
export const Navigation = () => {
  const [isOpen, setIsOpen] = useState(false);

  const router = useRouter();
  const pathname = usePathname();

  const onClick = (href: string) => {
    router.push(href);
    setIsOpen(false);
  };

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden size-9">
          <Menu className="size-4" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="px-2">
        <nav className="flex flex-col gap-y-2 pt-6">
          {routes.map((route) => (
            <Button
              key={route.href}
              variant={route.href === pathname ? "secondary" : "ghost"}
              onClick={() => onClick(route.href)}
              className="w-full justify-start"
            >
              {route.label}
            </Button>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
};
