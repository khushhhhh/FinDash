"use client";

import { toast } from "sonner";
import { useRef } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, ScanLine } from "lucide-react";

import { Button } from "@/components/ui/button";
import { convertAmountFromMiliunits } from "@/lib/utils";
import { usePaywall } from "@/features/subscriptions/hooks/use-paywall";
import { useScanBill } from "@/features/transactions/api/use-scan-bill";
import { useNewTransaction } from "@/features/transactions/hooks/use-new-transaction";

// Strips the "data:image/jpeg;base64," prefix FileReader adds — the OCR
// endpoint wants raw base64 image bytes, not a data URL.
const toRawBase64 = (dataUrl: string) => dataUrl.split(",")[1] ?? "";

export const ScanBillButton = () => {
  const inputRef = useRef<HTMLInputElement>(null);
  const searchParams = useSearchParams();
  const { shouldBlock, triggerPaywall } = usePaywall();

  const scanMutation = useScanBill();
  const { onOpen } = useNewTransaction();

  const onFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Allow re-selecting the same file to re-trigger onChange next time.
    e.target.value = "";

    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const image = toRawBase64(dataUrl);

      scanMutation.mutate(
        { image },
        {
          onSuccess: (response) => {
            const draft = response.data;
            const filteredAccountId = searchParams.get("accountId");

            onOpen({
              payee: draft.payee,
              amount:
                draft.amount != null
                  ? convertAmountFromMiliunits(draft.amount).toString()
                  : "",
              date: draft.date ? new Date(draft.date) : new Date(),
              categoryId: draft.categoryId,
              accountId:
                filteredAccountId && filteredAccountId !== "all"
                  ? filteredAccountId
                  : undefined,
            });
          },
        }
      );
    };
    reader.onerror = () => {
      toast.error("Couldn't read that image, please try again.");
    };
    reader.readAsDataURL(file);
  };

  const onClick = () => {
    if (shouldBlock) {
      triggerPaywall();
      return;
    }
    inputRef.current?.click();
  };

  const isPending = scanMutation.isPending;

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={onFileSelected}
      />
      <Button
        size="sm"
        variant="outline"
        className="w-full lg:w-auto"
        onClick={onClick}
        disabled={isPending}
      >
        {isPending ? (
          <Loader2 className="size-4 mr-2 animate-spin" />
        ) : (
          <ScanLine className="size-4 mr-2" />
        )}
        Scan Bill
      </Button>
    </>
  );
};
