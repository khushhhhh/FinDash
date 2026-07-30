import { toast } from "sonner";
import { InferRequestType, InferResponseType } from "hono";
import { useMutation } from "@tanstack/react-query";

import { client } from "@/lib/hono";

type ResponseType = InferResponseType<typeof client.api.bills.scan.$post, 200>;
type RequestType = InferRequestType<typeof client.api.bills.scan.$post>["json"];

export const useScanBill = () => {
  const mutation = useMutation<ResponseType, Error, RequestType>({
    mutationFn: async (json) => {
      const response = await client.api.bills.scan.$post({ json });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        const message =
          body && "error" in body ? body.error : "Failed to scan bill";
        throw new Error(message);
      }

      return await response.json();
    },
    onError: (err) => {
      toast.error(err.message || "Failed to scan bill");
    },
  });

  return mutation;
};
