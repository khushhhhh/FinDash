"use client";

import { useUser } from "@clerk/nextjs";

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
};

export const WelcomeMsg = () => {
  const { user, isLoaded } = useUser();

  return (
    <div>
      <h2 className="text-2xl font-semibold">
        {getGreeting()}{isLoaded && user?.firstName ? `, ${user.firstName}` : ""}.
      </h2>
      <p className="text-sm text-muted-foreground">
        Here&apos;s how your money moved recently.
      </p>
    </div>
  );
};
