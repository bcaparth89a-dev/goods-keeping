"use client";

import { createContext, useContext } from "react";

export interface UserProfile {
  id: string;
  name: string;
  role: string;
  email?: string | null;
}

export interface AdminContextType {
  user: UserProfile | null;
}

export const AdminContext = createContext<AdminContextType>({ user: null });

export const useAdminContext = () => useContext(AdminContext);

