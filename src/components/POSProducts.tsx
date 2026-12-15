import React, { useState, useMemo } from "react";
import { usePOS } from "../context/POSContext";
import POSVariantDialog from "./POSVariantDialog";
import { IconPackageOff, IconPlus, IconTag } from "@tabler/icons-react";
import toast from "react-hot-toast";
import { getProductCardPricing } from "../utils/promoEngine";

interface POSDecoupledItem {
  key: string;
  product: any;
  variant: any | null;
  variantId?: string;
  variantName: string;
  thumbnail: string;
  brand: string;
  name: string;
  sellingPrice: number;
  finalPrice: number;
  promoPrice: number;
  discount: number;
  badgeLabel: string | null;
  promoTag: string | null;
  sizes: string[];
}

const getVariantThumbnail = (variant: any, product: any): string => {
  if (variant?.images?.[0]?.url) return variant.images[0].url;
  if (typeof variant?.images?.[0] === "string") return variant.images[0];
  if (variant?.thumbnail?.url) return variant.thumbnail.url;
  if (typeof variant?.thumbnail === "string") return variant.thumbnail;
  if (product?.thumbnail?.url) return product.thumbnail.url;
  if (typeof product?.thumbnail === "string") return product.thumbnail;
  return "/placeholder.png";
};

const formatVariantName = (variant: any): string => {
  if (!variant) return "";
  const name = variant.name || variant.variantName || variant.color;
  if (!name || name === "Default" || name.toLowerCase() === "default") return "";
  return name
    .split(" ")
    .map(
      (word: string) =>
        word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
    )
    .join(" ");
};

export default function POSProducts() {
  const { products, promotions, selectedStockId, addItemToCart } = usePOS();
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | undefined>(undefined);
  const [selectedSize, setSelectedSize] = useState<string | undefined>(undefined);
  const [variantDialogOpen, setVariantDialogOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");

  const categories = useMemo(() => {
    const cats = new Set<string>();
    products.forEach((p: any) => {
      const cat = p.category?.name || p.category || p.type;
      if (cat && typeof cat === "string") cats.add(cat.trim().toUpperCase());
    });
    return ["ALL", ...Array.from(cats)];
  }, [products]);

  // Decouple all product variants into individual item cards
  const displayedItems = useMemo(() => {
    const items: POSDecoupledItem[] = [];

    products.forEach((product: any) => {
      if (product.isDeleted || product.status === false) return;

      const cat = (
        product.category?.name ||
        product.category ||
        product.type ||
        ""
      ).toUpperCase();
      if (selectedCategory !== "ALL" && cat !== selectedCategory) {
        return;
      }

      const activeVariants = Array.isArray(product.variants)
        ? product.variants.filter((v: any) => !v.isDeleted && v.status !== false)
        : [];

      if (activeVariants.length > 0) {
        activeVariants.forEach((variant: any, idx: number) => {
          const itemDiscountPercent =
            (product.discount || 0) + (variant.discount || 0);
          const sellingPrice = product.sellingPrice || 0;
          const itemFinalPrice =
            itemDiscountPercent > 0
              ? Math.round((sellingPrice * (1 - itemDiscountPercent / 100)) / 10) * 10
              : sellingPrice;
          const pricing = getProductCardPricing(product, variant, promotions);

          const variantId = variant.id || variant.variantId || `v-${idx}`;
          const variantName = formatVariantName(variant);

          items.push({
            key: `${product.id}_${variantId}`,
            product,
            variant,
            variantId,
            variantName,
            thumbnail: getVariantThumbnail(variant, product),
            brand: product.brand || "neverbe.",
            name: product.name,
            sellingPrice,
            finalPrice: itemFinalPrice,
            promoPrice: pricing.finalPrice,
            discount: itemDiscountPercent,
            badgeLabel: pricing.badgeLabel,
            promoTag: pricing.promoTag,
            sizes: Array.isArray(variant.sizes) ? variant.sizes : [],
          });
        });
      } else {
        const itemDiscountPercent = product.discount || 0;
        const sellingPrice = product.sellingPrice || 0;
        const itemFinalPrice =
          itemDiscountPercent > 0
            ? Math.round((sellingPrice * (1 - itemDiscountPercent / 100)) / 10) * 10
            : sellingPrice;
        const pricing = getProductCardPricing(product, null, promotions);

        items.push({
          key: `${product.id}_default`,
          product,
          variant: null,
          variantId: undefined,
          variantName: "",
          thumbnail: getVariantThumbnail(null, product),
          brand: product.brand || "NEVERBE",
          name: product.name,
          sellingPrice,
          finalPrice: itemFinalPrice,
          promoPrice: pricing.finalPrice,
          discount: itemDiscountPercent,
          badgeLabel: pricing.badgeLabel,
          promoTag: pricing.promoTag,
          sizes: Array.isArray(product.sizes) ? product.sizes : [],
        });
      }
    });

    return items;
  }, [products, promotions, selectedCategory]);

  // One-click direct add to cart for a specific size
  const handleDirectAddSize = async (item: POSDecoupledItem, size: string) => {
    if (!selectedStockId) {
      toast.error("Please select a stock location first");
      return;
    }

    const basePrice = item.product.sellingPrice || item.sellingPrice || 0;
    const autoDiscountPerUnit = Math.max(0, basePrice - item.finalPrice);

    let isMinusStock = false;
    try {
      const cached = localStorage.getItem(
        `neverbePOSInventoryCache_${selectedStockId}_${item.product.id}`
      );
      if (cached) {
        const inv = JSON.parse(cached);
        const match = inv.find(
          (i: any) =>
            (i.variantId === item.variantId || !item.variantId) &&
            i.size === size
        );
        if (match && match.quantity <= 0) {
          isMinusStock = true;
        }
      }
    } catch {
      // ignore
    }

    const itemData: any = {
      itemId: item.product.id,
      variantId: item.variantId,
      name: item.product.name,
      variantName: item.variantName || "Standard",
      thumbnail: item.thumbnail,
      size: size,
      discount: autoDiscountPerUnit * 1,
      type: "product",
      quantity: 1,
      price: item.product.sellingPrice,
      bPrice: item.product.buyingPrice || item.product.costPrice || 0,
      stockId: selectedStockId,
      brand: item.product.brand || "",
      category: item.product.category || "",
      isMinusStock,
    };

    try {
      await addItemToCart(itemData);
      toast.success(
        `Added ${item.name} (${item.variantName ? `${item.variantName} · ` : ""}Size ${size})`,
        { id: `cart-${item.key}-${size}`, duration: 1500 }
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to add to cart");
    }
  };

  // One-click direct add for items with no sizes
  const handleDirectAddItem = async (item: POSDecoupledItem) => {
    if (!selectedStockId) {
      toast.error("Please select a stock location first");
      return;
    }

    const basePrice = item.product.sellingPrice || item.sellingPrice || 0;
    const autoDiscountPerUnit = Math.max(0, basePrice - item.finalPrice);

    const itemData: any = {
      itemId: item.product.id,
      variantId: item.variantId,
      name: item.product.name,
      variantName: item.variantName || "Standard",
      thumbnail: item.thumbnail,
      size: "Standard",
      discount: autoDiscountPerUnit * 1,
      type: "product",
      quantity: 1,
      price: item.product.sellingPrice,
      bPrice: item.product.buyingPrice || item.product.costPrice || 0,
      stockId: selectedStockId,
      brand: item.product.brand || "",
      category: item.product.category || "",
      isMinusStock: false,
    };

    try {
      await addItemToCart(itemData);
      toast.success(
        `Added ${item.name}${item.variantName ? ` (${item.variantName})` : ""}`,
        { id: `cart-${item.key}`, duration: 1500 }
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to add to cart");
    }
  };

  // Card click handler:
  // - If item has no sizes: direct 1-click add
  // - If item has 1 size: direct 1-click add with that size
  // - If item has multiple sizes: opens streamlined dialog to pick size or configure quantity
  const handleCardClick = (item: POSDecoupledItem) => {
    if (!item.sizes || item.sizes.length === 0) {
      handleDirectAddItem(item);
      return;
    }
    if (item.sizes.length === 1) {
      handleDirectAddSize(item, item.sizes[0]);
      return;
    }
    setSelectedProduct(item.product);
    setSelectedVariantId(item.variantId);
    setSelectedSize(undefined);
    setVariantDialogOpen(true);
  };

  if (!selectedStockId) {
    return (
      <div className="flex-1 flex flex-col justify-center items-center bg-card rounded-2xl border border-card-border p-8 text-center">
        <IconPackageOff size={48} className="text-border-strong mb-3" />
        <h3 className="font-bold text-sm uppercase tracking-wider text-text-main font-display">
          No Stock Location Selected
        </h3>
        <p className="text-xs font-medium text-text-muted mt-1 max-w-sm">
          Please select a stock location from the top header to view available inventory.
        </p>
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="flex-1 flex flex-col justify-center items-center bg-card rounded-2xl border border-card-border p-8 text-center">
        <IconPackageOff size={48} className="text-border-strong mb-3" />
        <h3 className="font-bold text-sm uppercase tracking-wider text-text-main font-display">
          No Products Found
        </h3>
        <p className="text-xs font-medium text-text-muted mt-1 max-w-sm">
          There are currently no products available at this location or matching your search.
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Category Pills Header Bar */}
      {categories.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 scrollbar-hide shrink-0 px-0.5 justify-between">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide shrink-0">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-1.5 rounded-[10px] font-bold text-[10px] uppercase tracking-wider transition-colors duration-200 cursor-pointer whitespace-nowrap select-none font-mono ${
                  selectedCategory === cat
                    ? "bg-brand text-white border border-brand shadow-xs"
                    : "bg-card text-text-sub hover:text-text-main hover:bg-panel border border-card-border"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider shrink-0 pr-1 select-none font-mono">
            {displayedItems.length} {displayedItems.length === 1 ? "variant" : "variants"}
          </span>
        </div>
      )}

      <div className="flex-1 overflow-y-auto overflow-x-hidden bg-panel/65 p-2 sm:p-4 rounded-2xl border border-card-border shadow-inner mt-1">
        {displayedItems.length === 0 ? (
          <div className="flex-1 flex flex-col justify-center items-center py-16 text-center">
            <IconPackageOff size={40} className="text-border-strong mb-2" />
            <p className="text-xs font-bold text-text-sub uppercase tracking-wider font-mono">
              No items in this category
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2 sm:gap-4">
            {displayedItems.map((item) => (
              <div
                key={item.key}
                onClick={() => handleCardClick(item)}
                className="cursor-pointer transition-all duration-200 bg-card rounded-2xl border border-card-border shadow-xs hover:shadow-lg hover:border-brand hover:-translate-y-0.5 flex flex-col overflow-hidden group select-none"
              >
                {/* Variant Thumbnail Section */}
                <div className="relative pt-[100%] bg-surface overflow-hidden">
                  <img
                    src={item.thumbnail}
                    alt={
                      item.variantName
                        ? `${item.name} - ${item.variantName}`
                        : item.name
                    }
                    className="absolute inset-0 w-full h-full object-contain p-2 sm:p-3.5 transition-transform duration-300 group-hover:scale-108"
                    loading="lazy"
                  />
                  {item.badgeLabel && (
                    <div
                      className={`absolute top-2 left-2 px-1.5 sm:px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded-md shadow-xs z-10 font-mono ${
                        item.discount > 0 || item.promoPrice < item.finalPrice
                          ? "bg-red-600 text-white"
                          : "bg-amber-500 text-white"
                      }`}
                    >
                      {item.badgeLabel}
                    </div>
                  )}
                  {item.variantName && (
                    <div
                      className="absolute bottom-2 right-2 bg-card/95 backdrop-blur-sm text-text-main px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase rounded-md shadow-xs border border-card-border z-10 max-w-[90px] sm:max-w-[130px] truncate font-mono"
                      title={item.variantName}
                    >
                      {item.variantName}
                    </div>
                  )}

                  {/* Studio Quick Select Hover Action */}
                  <div className="absolute inset-0 bg-brand/15 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                    <span className="w-9 h-9 rounded-[10px] bg-brand text-white flex items-center justify-center shadow-lg transform scale-90 group-hover:scale-100 transition-transform">
                      <IconPlus size={18} />
                    </span>
                  </div>
                </div>

                {/* Info Section */}
                <div className="p-2.5 sm:p-3.5 flex flex-col flex-1 border-t border-card-border bg-card">
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="block text-text-muted font-bold text-[9px] tracking-widest uppercase truncate font-mono">
                      {item.brand || "neverbe."}
                    </span>
                    {item.variantName && (
                      <span
                        className="text-[9px] font-bold text-text-sub uppercase tracking-wider bg-surface px-1.5 py-0.5 rounded border border-card-border truncate max-w-[80px] sm:max-w-[110px] font-mono"
                        title={item.variantName}
                      >
                        {item.variantName}
                      </span>
                    )}
                  </div>

                  <h3
                    className="font-bold text-text-main text-xs md:text-sm leading-snug mb-2 line-clamp-2 min-h-[2.6em] group-hover:text-brand transition-colors font-display"
                    title={
                      item.variantName
                        ? `${item.name} (${item.variantName})`
                        : item.name
                    }
                  >
                    {item.name}
                  </h3>

                  {/* Quick Size Select Pills - 1-Click Direct Add to Cart */}
                  {item.sizes.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap mb-2.5 pt-0.5">
                      {item.sizes.map((size: string) => (
                        <button
                          key={size}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDirectAddSize(item, size);
                          }}
                          className="px-2 py-0.5 rounded-md bg-canvas hover:bg-brand hover:text-white text-text-main text-[10px] font-bold border border-card-border hover:border-brand transition-colors cursor-pointer active:scale-95 font-mono"
                          title={`Add size ${size} to cart`}
                        >
                          {size}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Price Row */}
                  <div className="mt-auto pt-2 border-t border-card-border/70 flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-1 flex-wrap">
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span
                          className={`font-extrabold text-xs sm:text-base leading-none font-mono ${
                            item.discount > 0 || item.promoPrice < item.finalPrice
                              ? "text-red-600"
                              : "text-text-main"
                          }`}
                        >
                          Rs. {Math.min(item.finalPrice, item.promoPrice).toLocaleString()}
                        </span>
                        {(item.discount > 0 || item.promoPrice < item.sellingPrice) && (
                          <span className="line-through text-text-muted font-medium text-[11px] font-mono">
                            Rs. {item.sellingPrice?.toLocaleString()}
                          </span>
                        )}
                      </div>
                      {item.sellingPrice > Math.min(item.finalPrice, item.promoPrice) && (
                        <span className="text-[9px] font-bold text-red-700 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded font-mono">
                          Save Rs. {(item.sellingPrice - Math.min(item.finalPrice, item.promoPrice)).toLocaleString()}
                        </span>
                      )}
                    </div>
                    {item.promoTag && (
                      <div
                        className="inline-flex items-start gap-1 text-[9px] leading-snug font-bold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-1 rounded font-mono w-full"
                        title={item.promoTag}
                      >
                        <IconTag size={10} className="shrink-0 mt-0.5" />
                        <span className="break-words">{item.promoTag}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Streamlined Size & Quantity Dialog (Focused on decoupled variant) */}
      <POSVariantDialog
        open={variantDialogOpen}
        onClose={() => {
          setVariantDialogOpen(false);
          setSelectedProduct(null);
          setSelectedVariantId(undefined);
          setSelectedSize(undefined);
        }}
        product={selectedProduct}
        initialVariantId={selectedVariantId}
        initialSize={selectedSize}
        hideVariantSelector={true}
      />
    </>
  );
}
