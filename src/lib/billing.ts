import { Capacitor } from "@capacitor/core";
import { authFetch, getApiBaseUrl } from "@/lib/exchange-hub-api";

export type BillingProductId =
  | "plus"
  | "pro"
  | "credits100"
  | "credits300"
  | "credits500"
  | "credits1500";

export const BILLING_PRODUCTS: Record<BillingProductId, {
  kind: "subscription" | "consumable";
  stripePlanType: string;
  playProductId: string;
}> = {
  plus: {
    kind: "subscription",
    stripePlanType: "plus",
    playProductId: "nexus_plus_monthly",
  },
  pro: {
    kind: "subscription",
    stripePlanType: "pro",
    playProductId: "nexus_pro_monthly",
  },
  credits100: {
    kind: "consumable",
    stripePlanType: "credits100",
    playProductId: "nexus_credits_100",
  },
  credits300: {
    kind: "consumable",
    stripePlanType: "credits300",
    playProductId: "nexus_credits_300",
  },
  credits500: {
    kind: "consumable",
    stripePlanType: "credits500",
    playProductId: "nexus_credits_500",
  },
  credits1500: {
    kind: "consumable",
    stripePlanType: "credits1500",
    playProductId: "nexus_credits_1500",
  },
};

export const isAndroidNativeBilling = () =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";

export async function startBillingCheckout(productId: BillingProductId): Promise<void> {
  const product = BILLING_PRODUCTS[productId];
  if (!product) {
    throw new Error("Produto de billing inválido.");
  }

  if (isAndroidNativeBilling()) {
    throw new Error(
      `Google Play Billing preparado, mas ainda não ativado para compras reais. ` +
      `Crie o produto ${product.playProductId} no Play Console e conecte a validação de recibo antes de liberar.`
    );
  }

  const response = await authFetch(`${getApiBaseUrl()}/stripe/create-checkout-session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ planType: product.stripePlanType }),
  });

  const responseData = await response.json();
  if (!response.ok) {
    throw new Error(responseData.error || "Erro ao iniciar checkout");
  }
  if (!responseData?.data?.url) {
    throw new Error("Checkout não retornou URL válida.");
  }

  window.location.href = responseData.data.url;
}
