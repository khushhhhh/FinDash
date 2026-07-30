import { Bell, Search } from "lucide-react";
import { UserButton } from "@clerk/nextjs";

import { Button } from "@/components/ui/button";
import { Navigation } from "@/components/navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { WelcomeMsg } from "@/components/welcome-msg";
import { Filters } from "@/components/filters";

export const Topbar = () => {
  return (
    <div className="border-b bg-background">
      <div className="flex items-center justify-between gap-x-4 px-4 lg:px-8 py-4">
        <div className="flex items-center gap-x-3">
          <Navigation />
          <WelcomeMsg />
        </div>
        <div className="flex items-center gap-x-1 shrink-0">
          <Filters />
          <Button variant="ghost" size="icon" className="size-9 hidden sm:inline-flex" disabled>
            <Search className="size-4" />
          </Button>
          <Button variant="ghost" size="icon" className="size-9 hidden sm:inline-flex" disabled>
            <Bell className="size-4" />
          </Button>
          <ThemeToggle />
          <UserButton afterSignOutUrl="/" />
        </div>
      </div>
    </div>
  );
};
