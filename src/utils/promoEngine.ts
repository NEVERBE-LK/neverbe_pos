import type { POSCartItem, POSProduct, POSVariant } from "@/model/POSTypes";

export interface POSPromotionCondition {
  type?: string;
  value?: unknown;
  variantMode?: string;
  variantIds?: string[];
  productIds?: string[];
}

export interface POSPromotionAction {
  type?: string;
  value?: number;
  maxDiscount?: number;
  freeProductId?: string;
}

export interface POSProductVariantTarget {
  productId: string;
  variantMode?: string;
  variantIds?: string[];
}

export interface POSPromotion {
  id: string;
  name: string;
  description?: string;
  type: "COMBO" | "BOGO" | "PERCENTAGE" | "PERCENTAGE_OFF" | "FIXED" | "FIXED_OFF" | "FREE_SHIPPING" | "FREE_ITEM" | string;
  priority?: number;
  stackable?: boolean;
  isActive?: boolean;
  status?: string;
  startDate?: unknown;
  endDate?: unknown;
  usageLimit?: number | null;
  usageCount?: number;
  conditions?: POSPromotionCondition[];
  actions?: POSPromotionAction[];
  applicableProducts?: string[];
  applicableProductVariants?: POSProductVariantTarget[];
  applicableCategories?: string[];
  applicableBrands?: string[];
  excludedProducts?: string[];
}

export interface POSPromoWinner {
  id: string;
  name: string;
  discount: number;
  isFreeShipping?: boolean;
}

export interface POSEvaluatedPromotion {
  id: string;
  name: string;
  description: string;
  type: string;
  priority: number;
  stackable: boolean;
  isEligible: boolean;
  savings: number;
  progress: number;
  remaining: number;
  hintText: string;
  isFreeShipping: boolean;
}

export interface POSPromoEvaluationResult {
  promotions: POSEvaluatedPromotion[];
  winners: POSPromoWinner[];
  totalPromotionDiscount: number;
  appliedPromotionIds: string[];
}

export interface ProductPromoPreview {
  effectivePrice: number;
  promoDiscountPercent: number;
  promoBadgeText: string | null;
  appliedPromoName: string | null;
  hasPromoDiscount: boolean;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

function parseDateSafe(val: unknown): Date | null {
  if (!val) return null;
  if (typeof val === "string" || typeof val === "number") {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === "object" && val !== null && "seconds" in val) {
    const secs = Number((val as { seconds?: number }).seconds);
    return Number.isFinite(secs) ? new Date(secs * 1000) : null;
  }
  return null;
}

export function isPOSPromoDateValid(promo: POSPromotion): boolean {
  if (promo.isActive === false) return false;
  if (promo.status && promo.status.toUpperCase() === "INACTIVE") return false;
  const now = Date.now();
  const start = parseDateSafe(promo.startDate);
  if (start && now < start.getTime()) return false;
  const end = parseDateSafe(promo.endDate);
  if (end && now > end.getTime()) return false;
  if (
    promo.usageLimit &&
    Number(promo.usageLimit) > 0 &&
    Number(promo.usageCount || 0) >= Number(promo.usageLimit)
  ) {
    return false;
  }
  return true;
}

function isMinAmountCondition(type: string): boolean {
  return type === "MIN_AMOUNT" || type === "MIN_ORDER_AMOUNT";
}

function extractSpecificProductTargets(promo: POSPromotion): POSProductVariantTarget[] {
  const conditions = Array.isArray(promo.conditions) ? promo.conditions : [];
  const targets: POSProductVariantTarget[] = [];
  for (const c of conditions) {
    if (c?.type !== "SPECIFIC_PRODUCT") continue;
    if (typeof c.value === "string" && c.value.trim()) {
      targets.push({
        productId: c.value.trim(),
        variantMode: c.variantMode || "ALL_VARIANTS",
        variantIds: Array.isArray(c.variantIds) ? c.variantIds : [],
      });
    }
    if (Array.isArray(c.productIds)) {
      for (const pid of c.productIds) {
        if (typeof pid === "string" && pid.trim()) {
          targets.push({
            productId: pid.trim(),
            variantMode: c.variantMode || "ALL_VARIANTS",
            variantIds: Array.isArray(c.variantIds) ? c.variantIds : [],
          });
        }
      }
    }
  }
  return targets;
}

function matchesVariantTarget(
  itemId: string,
  variantId: string | undefined,
  targets: POSProductVariantTarget[],
): boolean {
  return targets.some((target) => {
    if (target.productId !== itemId) return false;
    if (!target.variantMode || target.variantMode === "ALL_VARIANTS") return true;
    if (target.variantMode === "SPECIFIC_VARIANTS" && Array.isArray(target.variantIds)) {
      return Boolean(variantId && target.variantIds.includes(variantId));
    }
    return false;
  });
}

function getEligibleCartItems(promo: POSPromotion, items: POSCartItem[]): POSCartItem[] {
  let eligible = [...items];

  if (Array.isArray(promo.excludedProducts) && promo.excludedProducts.length > 0) {
    eligible = eligible.filter((it) => !promo.excludedProducts!.includes(it.itemId));
    if (eligible.length === 0) return [];
  }

  if (Array.isArray(promo.applicableProductVariants) && promo.applicableProductVariants.length > 0) {
    eligible = eligible.filter((it) =>
      matchesVariantTarget(it.itemId, it.variantId, promo.applicableProductVariants!),
    );
    if (eligible.length === 0) return [];
  }

  const specTargets = extractSpecificProductTargets(promo);
  if (specTargets.length > 0) {
    eligible = eligible.filter((it) => matchesVariantTarget(it.itemId, it.variantId, specTargets));
    if (eligible.length === 0) return [];
  } else if (Array.isArray(promo.applicableProducts) && promo.applicableProducts.length > 0) {
    eligible = eligible.filter((it) => promo.applicableProducts!.includes(it.itemId));
    if (eligible.length === 0) return [];
  } else if (
    (Array.isArray(promo.applicableCategories) && promo.applicableCategories.length > 0) ||
    (Array.isArray(promo.applicableBrands) && promo.applicableBrands.length > 0)
  ) {
    if (promo.applicableCategories?.length) {
      const allowed = promo.applicableCategories.map((c) => c.trim().toLowerCase());
      eligible = eligible.filter(
        (it) => Boolean(it.category && allowed.includes(it.category.trim().toLowerCase())),
      );
    }
    if (promo.applicableBrands?.length) {
      const allowed = promo.applicableBrands.map((b) => b.trim().toLowerCase());
      eligible = eligible.filter(
        (it) => Boolean(it.brand && allowed.includes(it.brand.trim().toLowerCase())),
      );
    }
    if (eligible.length === 0) return [];
  }

  return eligible;
}

function getPromoAction(promo: POSPromotion): {
  actionType: string;
  value: number;
  maxDiscount: number;
  freeProductId?: string;
} {
  const action = Array.isArray(promo.actions) ? promo.actions[0] : undefined;
  const actionType = String(action?.type || promo.type || "")
    .trim()
    .toUpperCase();
  return {
    actionType,
    value: Number(action?.value) || 0,
    maxDiscount: Number(action?.maxDiscount) || 0,
    freeProductId: action?.freeProductId,
  };
}

function calculatePromoMonetarySavings(promo: POSPromotion, items: POSCartItem[]): number {
  const eligibleItems = getEligibleCartItems(promo, items);
  if (eligibleItems.length === 0) return 0;

  const { actionType, value, maxDiscount, freeProductId } = getPromoAction(promo);
  if (actionType === "FREE_SHIPPING") return 0;

  const eligibleGross = round2(
    eligibleItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
  );
  const eligibleItemDiscounts = round2(
    eligibleItems.reduce((sum, item) => sum + Math.max(0, item.discount || 0), 0),
  );
  const eligibleQty = eligibleItems.reduce((sum, item) => sum + item.quantity, 0);

  let grossDiscount = 0;
  switch (actionType) {
    case "PERCENTAGE_OFF":
    case "PERCENTAGE": {
      grossDiscount = (eligibleGross * value) / 100;
      if (maxDiscount > 0) grossDiscount = Math.min(grossDiscount, maxDiscount);
      grossDiscount = Math.min(grossDiscount, eligibleGross);
      break;
    }
    case "FIXED_OFF":
    case "FIXED": {
      const minQtyCond = promo.conditions?.find((c) => c.type === "MIN_QUANTITY");
      const minQty = minQtyCond ? Number(minQtyCond.value) : 0;
      if (minQty > 0) {
        const mult = Math.floor(eligibleQty / minQty);
        grossDiscount = Math.min(value * mult, eligibleGross);
      } else {
        grossDiscount = Math.min(value, eligibleGross);
      }
      break;
    }
    case "FREE_ITEM": {
      if (freeProductId) {
        const freeIt = eligibleItems.find((it) => it.itemId === freeProductId);
        if (freeIt) grossDiscount = freeIt.price;
      }
      break;
    }
    case "BOGO": {
      const unitPrices: number[] = [];
      for (const it of eligibleItems) {
        for (let i = 0; i < it.quantity; i += 1) unitPrices.push(it.price);
      }
      if (unitPrices.length >= 2) {
        unitPrices.sort((a, b) => a - b);
        const freeCount = Math.floor(unitPrices.length / 2);
        grossDiscount = unitPrices.slice(0, freeCount).reduce((s, p) => s + p, 0);
      }
      break;
    }
    default:
      return 0;
  }

  // Anti-double-dipping: incremental savings above item discounts on eligible items.
  return round2(Math.max(0, round2(grossDiscount) - eligibleItemDiscounts));
}

function isPromoEligible(
  promo: POSPromotion,
  items: POSCartItem[],
  cartNetTotal: number,
): boolean {
  if (!isPOSPromoDateValid(promo)) return false;
  const eligibleItems = getEligibleCartItems(promo, items);
  if (eligibleItems.length === 0) return false;

  const conditions = Array.isArray(promo.conditions) ? promo.conditions : [];
  if (conditions.length === 0) return true;

  const eligibleQty = eligibleItems.reduce((sum, it) => sum + it.quantity, 0);
  return conditions.every((cond) => {
    const condType = String(cond.type || "");
    if (isMinAmountCondition(condType)) {
      const minAmt = Number(cond.value) || 0;
      return minAmt <= 0 || cartNetTotal >= minAmt;
    }
    switch (condType) {
      case "MIN_QUANTITY": {
        const minQty = Number(cond.value) || 0;
        return minQty <= 0 || eligibleQty >= minQty;
      }
      case "CATEGORY": {
        const target = String(cond.value || "").trim().toLowerCase();
        const allowed = promo.applicableCategories?.map((c) => c.trim().toLowerCase()) || [];
        return items.some((it) => {
          const cat = (it.category || "").trim().toLowerCase();
          return Boolean(cat) && (cat === target || allowed.includes(cat));
        });
      }
      default:
        return true;
    }
  });
}

function buildHintText(
  promo: POSPromotion,
  items: POSCartItem[],
  cartNetTotal: number,
  eligible: boolean,
): { hintText: string; progress: number; remaining: number } {
  const eligibleItems = getEligibleCartItems(promo, items);
  const { actionType, value } = getPromoAction(promo);
  const reward =
    actionType === "PERCENTAGE" || actionType === "PERCENTAGE_OFF"
      ? `${value}% OFF`
      : actionType === "BOGO"
        ? "Buy 1 Get 1"
        : actionType === "FREE_SHIPPING"
          ? "Free Shipping"
          : `Rs. ${value.toLocaleString()} OFF`;

  const minQtyCond = promo.conditions?.find((c) => c.type === "MIN_QUANTITY");
  if (minQtyCond && Number(minQtyCond.value) > 0) {
    const req = Number(minQtyCond.value);
    const cur = eligibleItems.reduce((sum, it) => sum + it.quantity, 0);
    const rem = Math.max(0, req - cur);
    const prog = Math.min(100, Math.round((cur / req) * 100));
    return {
      hintText: eligible
        ? `${promo.name} (${reward})`
        : `${promo.name}: add ${rem} more item${rem === 1 ? "" : "s"} for ${reward}`,
      progress: prog,
      remaining: rem,
    };
  }

  const minAmtCond = promo.conditions?.find((c) => isMinAmountCondition(String(c.type || "")));
  if (minAmtCond && Number(minAmtCond.value) > 0) {
    const req = Number(minAmtCond.value);
    const rem = Math.max(0, round2(req - cartNetTotal));
    const prog = Math.min(100, Math.round((cartNetTotal / req) * 100));
    return {
      hintText: eligible
        ? `${promo.name} (${reward})`
        : `${promo.name}: spend Rs. ${rem.toLocaleString()} more for ${reward}`,
      progress: prog,
      remaining: rem,
    };
  }

  return {
    hintText: `${promo.name} (${reward})`,
    progress: eligible ? 100 : 0,
    remaining: 0,
  };
}

/**
 * Evaluates active POS promotions with the same priority, stackable, BOGO,
 * min-quantity scaling, and anti-double-dipping logic used by the Go backend.
 */
export function evaluatePOSPromotions(
  rawPromos: POSPromotion[],
  items: POSCartItem[],
): POSPromoEvaluationResult {
  if (!items || items.length === 0 || !rawPromos || rawPromos.length === 0) {
    return {
      promotions: [],
      winners: [],
      totalPromotionDiscount: 0,
      appliedPromotionIds: [],
    };
  }

  const cartNetTotal = round2(
    items.reduce((sum, it) => sum + Math.max(0, it.price * it.quantity - (it.discount || 0)), 0),
  );

  const ordered = [...rawPromos]
    .filter((p) => isPOSPromoDateValid(p))
    .sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0));

  const evaluated: POSEvaluatedPromotion[] = [];
  const winners: POSPromoWinner[] = [];
  let runningDiscount = 0;
  let hasMonetaryPromo = false;
  let monetaryLocked = false;

  for (const promo of ordered) {
    const { actionType } = getPromoAction(promo);
    const isFreeShipping = actionType === "FREE_SHIPPING";
    const eligible = isPromoEligible(promo, items, cartNetTotal);
    const savings = eligible ? calculatePromoMonetarySavings(promo, items) : 0;
    const hint = buildHintText(promo, items, cartNetTotal, eligible);

    evaluated.push({
      id: promo.id,
      name: promo.name,
      description: promo.description || "",
      type: promo.type,
      priority: Number(promo.priority) || 0,
      stackable: Boolean(promo.stackable),
      isEligible: eligible,
      savings,
      progress: hint.progress,
      remaining: hint.remaining,
      hintText: hint.hintText,
      isFreeShipping,
    });

    if (!eligible || isFreeShipping) {
      continue;
    }
    if (monetaryLocked || (!promo.stackable && hasMonetaryPromo)) {
      continue;
    }

    const remainingNet = round2(Math.max(0, cartNetTotal - runningDiscount));
    const capped = round2(Math.min(savings, remainingNet));
    if (capped > 0) {
      runningDiscount = round2(runningDiscount + capped);
      winners.push({ id: promo.id, name: promo.name, discount: capped });
      hasMonetaryPromo = true;
      if (!promo.stackable) {
        monetaryLocked = true;
      }
    }
  }

  return {
    promotions: evaluated,
    winners,
    totalPromotionDiscount: runningDiscount,
    appliedPromotionIds: winners.map((w) => w.id),
  };
}

function isProductTargetedByPromo(
  product: POSProduct,
  variantId: string | undefined,
  promo: POSPromotion,
): boolean {
  if (!isPOSPromoDateValid(promo)) return false;
  const fakeItem: POSCartItem = {
    itemId: product.id,
    variantId: variantId || "",
    name: product.name,
    variantName: "",
    thumbnail: "",
    size: "",
    discount: 0,
    type: "product",
    quantity: 1,
    price: product.sellingPrice || 0,
    bPrice: product.buyingPrice || 0,
    stockId: "",
    brand: product.brand || "",
    category: product.category || "",
  };
  return getEligibleCartItems(promo, [fakeItem]).length > 0;
}

/**
 * Computes item-card display pricing combining product/variant discount
 * and any applicable active Store Promotion (mirroring web storefront rules).
 */
export function getProductCardPricing(
  product: POSProduct,
  variant: POSVariant | null,
  rawPromos: POSPromotion[],
): {
  sellingPrice: number;
  finalPrice: number;
  discountPercent: number;
  badgeLabel: string | null;
  promoTag: string | null;
  hasDiscount: boolean;
} {
  const sellingPrice = Number(product.sellingPrice || 0);
  const variantId = variant ? variant.id || variant.variantId : undefined;
  const itemDiscountPercent =
    Number(product.discount || 0) + Number((variant as { discount?: number } | null)?.discount || 0);

  const itemFinalPrice =
    itemDiscountPercent > 0
      ? Math.round((sellingPrice * (1 - itemDiscountPercent / 100)) / 10) * 10
      : sellingPrice;

  let bestPromoPrice = itemFinalPrice;
  let appliedPromoName: string | null = null;
  let promoTag: string | null = null;

  const activePromos = [...(rawPromos || [])]
    .filter((p) => isPOSPromoDateValid(p))
    .sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0));

  for (const promo of activePromos) {
    if (!isProductTargetedByPromo(product, variantId, promo)) continue;

    const { actionType, value, maxDiscount } = getPromoAction(promo);
    if (actionType === "FREE_SHIPPING") continue;

    const conds = Array.isArray(promo.conditions) ? promo.conditions : [];
    const hasCartGate = conds.some((c) => {
      const t = String(c?.type || "");
      return t === "MIN_QUANTITY" || isMinAmountCondition(t);
    });

    if (hasCartGate) {
      if (!promoTag) promoTag = promo.name;
      continue;
    }

    let promoCandidate = sellingPrice;
    if (actionType === "PERCENTAGE" || actionType === "PERCENTAGE_OFF") {
      let off = (sellingPrice * value) / 100;
      if (maxDiscount > 0) off = Math.min(off, maxDiscount);
      promoCandidate = Math.max(0, Math.round((sellingPrice - off) / 10) * 10);
    } else if (actionType === "FIXED" || actionType === "FIXED_OFF") {
      promoCandidate = Math.max(0, sellingPrice - value);
    } else {
      if (!promoTag) promoTag = promo.name;
      continue;
    }

    if (promoCandidate < bestPromoPrice) {
      bestPromoPrice = promoCandidate;
      appliedPromoName = promo.name;
    } else if (!promoTag && promoCandidate < sellingPrice) {
      promoTag = promo.name;
    }
  }

  const effectiveFinal = Math.min(itemFinalPrice, bestPromoPrice);
  const effectivePct =
    sellingPrice > 0 && effectiveFinal < sellingPrice
      ? Math.round(((sellingPrice - effectiveFinal) / sellingPrice) * 1000) / 10
      : itemDiscountPercent;

  const badgeLabel =
    effectiveFinal < itemFinalPrice && appliedPromoName
      ? `-${effectivePct}% PROMO`
      : itemDiscountPercent > 0
        ? `-${itemDiscountPercent}%`
        : promoTag
          ? "PROMO"
          : null;

  return {
    sellingPrice,
    finalPrice: effectiveFinal,
    discountPercent: effectivePct,
    badgeLabel,
    promoTag: appliedPromoName || promoTag,
    hasDiscount: effectiveFinal < sellingPrice || itemDiscountPercent > 0,
  };
}
