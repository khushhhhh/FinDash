import { create } from "zustand";

export type NewTransactionDraft = {
  payee?: string;
  amount?: string; // dollar string, e.g. "4.50" — "" if unknown
  date?: Date;
  categoryId?: string | null;
  accountId?: string;
};

type NewTransactionState = {
  isOpen: boolean;
  defaultValues?: NewTransactionDraft;
  onOpen: (defaultValues?: NewTransactionDraft) => void;
  onClose: () => void;
};

export const useNewTransaction = create<NewTransactionState>((set) => ({
  isOpen: false,
  defaultValues: undefined,
  onOpen: (defaultValues) => set({ isOpen: true, defaultValues }),
  onClose: () => set({ isOpen: false, defaultValues: undefined }),
}));
