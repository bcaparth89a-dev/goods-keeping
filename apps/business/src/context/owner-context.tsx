"use client";

import { createContext, useContext } from "react";

export interface UserProfile {
  id: string;
  role: string;
  name: string;
  email?: string | null;
  isActive: boolean;
}

export interface BusinessProfile {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  status: string;
}

export interface OwnerContextType {
  user: UserProfile | null;
  business: BusinessProfile | null;
}

export const OwnerContext = createContext<OwnerContextType>({
  user: null,
  business: null,
});

export const useOwnerContext = () => useContext(OwnerContext);

