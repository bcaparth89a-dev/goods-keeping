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

export interface PartnerContextType {
  user: UserProfile | null;
  business: BusinessProfile | null;
  permissions: string[];
  tabs?: string[];
}

export const PartnerContext = createContext<PartnerContextType>({
  user: null,
  business: null,
  permissions: [],
});

export const usePartnerContext = () => useContext(PartnerContext);

