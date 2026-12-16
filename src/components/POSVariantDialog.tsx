import React, { useState, useEffect } from "react";
import { Modal, Button, InputNumber, Spin, Tag } from "antd";
import { IconX, IconMinus, IconPlus, IconLock } from "@tabler/icons-react";
import { usePOS } from "../context/POSContext";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { getPOSUserPermissions, getPOSUserRole } from "@/lib/authToken";
import POSCredentialVerifyAndRequestAuthorizeForm from "./POSCredentialVerifyAndRequestAuthorizeForm";
import { POS_FULLSCREEN_MODAL_PROPS } from "./fullscreenModalProps";

interface POSVariantDialogProps {
  open: boolean;
  onClose: () => void;
  product: any;
  initialVariantId?: string;
  initialSize?: string;
  onAddToCart?: (item: any) => void;
  hideVariantSelector?: boolean;
}

export default function POSVariantDialog({
  open,
  onClose,
  product,
  initialVariantId,
  initialSize,
  onAddToCart,
  hideVariantSelector,
}: POSVariantDialogProps) {
  const { selectedStockId, addItemToCart } = usePOS();

  const [selectedVariant, setSelectedVariant] = useState<any>(null);
  const [selectedSize, setSelectedSize] = useState<string>("");
  const [quantity, setQuantity] = useState(1);
  const [discount, setDiscount] = useState(0);
  const [inventory, setInventory] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);

  // Manual discount security clearance
  const checkManualDiscountPermission = () => {
    const role = getPOSUserRole();
    if (role === "admin" || role === "superadmin") return true;
    return getPOSUserPermissions().includes("apply_manual_discount");
  };

  const [hasDiscountAuth, setHasDiscountAuth] = useState(false);
  const [showDiscountAuthModal, setShowDiscountAuthModal] = useState(false);
  const isDiscountAllowed = checkManualDiscountPermission() || hasDiscountAuth;

  // Calculate automatic discount and rounded price
  const basePrice = product?.sellingPrice || 0;
  const discountPercent =
    (product?.discount || 0) + (selectedVariant?.discount || 0);
  const priceAfterPercent = basePrice * (1 - discountPercent / 100);
  const roundedPrice = Math.round(priceAfterPercent / 10) * 10;
  const autoDiscountPerUnit = basePrice - roundedPrice;

  // Helper to format variant name
  const formatVariantName = (variant: any) => {
    if (!variant) return "Default";
    const name = variant.name || variant.variantName || variant.color;
    if (!name || name === "Default") return "Standard";

    // Capitalize first letter of each word
    return name
      .split(" ")
      .map(
        (word: string) =>
          word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
      )
      .join(" ");
  };

  const getVariantImage = (variant: any, p: any): string => {
    if (variant?.images?.[0]?.url) return variant.images[0].url;
    if (typeof variant?.images?.[0] === "string") return variant.images[0];
    if (variant?.thumbnail?.url) return variant.thumbnail.url;
    if (typeof variant?.thumbnail === "string") return variant.thumbnail;
    if (p?.thumbnail?.url) return p.thumbnail.url;
    if (typeof p?.thumbnail === "string") return p.thumbnail;
    return "/placeholder.png";
  };

  useEffect(() => {
    if (open && product && selectedStockId) {
      fetchInventory();
    }
  }, [open, product, selectedStockId]);

  const prevVariantIdRef = React.useRef<string | null>(null);

  useEffect(() => {
    if (open) {
      let activeVar = null;
      if (product?.variants?.length) {
        if (initialVariantId) {
          const found = product.variants.find(
            (v: any) => (v.id || v.variantId) === initialVariantId,
          );
          if (found) activeVar = found;
        }
        if (!activeVar) activeVar = product.variants[0];
      } else {
        activeVar = {
          id: undefined,
          variantId: undefined,
          name: "Standard",
          discount: 0,
          thumbnail: product?.thumbnail,
          sizes: Array.isArray(product?.sizes) ? product.sizes : [],
        };
      }
      setSelectedVariant(activeVar);
      prevVariantIdRef.current = activeVar
        ? activeVar.id || activeVar.variantId
        : null;
      setSelectedSize(initialSize || "");
      setQuantity(1);
      setDiscount(0);
    } else {
      prevVariantIdRef.current = null;
    }
  }, [open, product, initialVariantId, initialSize]);

  // Clear size only when user explicitly switches variant inside an open dialog
  useEffect(() => {
    if (!open || !selectedVariant) return;
    const currentId = selectedVariant.id || selectedVariant.variantId;
    if (prevVariantIdRef.current && prevVariantIdRef.current !== currentId) {
      setSelectedSize("");
    }
    prevVariantIdRef.current = currentId;
  }, [selectedVariant, open]);

  const fetchInventory = async () => {
    if (!product || !selectedStockId) return;
    setLoading(true);
    const cacheKey = `neverbePOSInventoryCache_${selectedStockId}_${product.id}`;
    try {
      if (navigator.onLine) {
        const { data } = await api.get("/api/v1/pos/inventory", {
          params: { stockId: selectedStockId, productId: product.id },
        });
        const invData = Array.isArray(data) ? data : [];
        setInventory(invData);
        localStorage.setItem(cacheKey, JSON.stringify(invData));
      } else {
        const cached = localStorage.getItem(cacheKey);
        setInventory(cached ? JSON.parse(cached) : []);
      }
    } catch (error) {
      console.error("Failed to fetch inventory:", error);
      const cached = localStorage.getItem(cacheKey);
      setInventory(cached ? JSON.parse(cached) : []);
    } finally {
      setLoading(false);
    }
  };

  const getVariantSizes = () => {
    if (!selectedVariant) return [];

    const targetVariantId = selectedVariant.id || selectedVariant.variantId;

    // Use predefined sizes from the variant payload if available
    const variantSizes = Array.isArray(selectedVariant.sizes)
      ? selectedVariant.sizes
      : Array.isArray(product?.sizes)
        ? product.sizes
        : [];

    if (variantSizes.length > 0) {
      return variantSizes.map((sizeOption) => {
        const invMatch = inventory.find(
          (inv) =>
            (inv.variantId === targetVariantId || !targetVariantId) &&
            inv.size === sizeOption,
        );
        return {
          size: sizeOption,
          stock: invMatch ? invMatch.quantity : 0,
        };
      });
    }

    // Fallback: Use sizes directly from inventory if variant lacks a sizes array
    if (!inventory.length) return [];

    return inventory
      .filter((inv) => inv.variantId === targetVariantId || !targetVariantId)
      .map((inv) => ({
        size: inv.size,
        stock: inv.quantity,
      }));
  };

  const availableSizes = getVariantSizes();
  const hasSizes = availableSizes.length > 0;

  // Auto-select the sole size when a variant only has one size option
  useEffect(() => {
    if (open && availableSizes.length === 1 && !selectedSize) {
      setSelectedSize(availableSizes[0].size);
    }
  }, [open, availableSizes, selectedSize]);

  const getSelectedStock = () => {
    if (!selectedVariant || !selectedSize) return 0;
    const targetVariantId = selectedVariant.id || selectedVariant.variantId;
    const inv = inventory.find(
      (i) =>
        (i.variantId === targetVariantId || !targetVariantId) &&
        i.size === selectedSize,
    );
    return inv?.quantity || 0;
  };

  const handleAddToCart = async () => {
    if (!product || !selectedVariant) {
      toast.error("Invalid item selection");
      return;
    }

    if (hasSizes && !selectedSize) {
      toast.error("Please select a size");
      return;
    }

    if (quantity < 1) {
      toast.error("Quantity must be at least 1");
      return;
    }

    const stockQty = getSelectedStock();
    if (quantity > stockQty && stockQty > 0) {
      toast("Warning: Quantity exceeds available stock", { icon: "⚠️" });
    }

    if (discount > 0 && !isDiscountAllowed) {
      toast.error("Manual discount blocked: Security clearance required");
      setShowDiscountAuthModal(true);
      return;
    }

    setAdding(true);
    try {
      const itemData = {
        itemId: product.id,
        variantId: selectedVariant.id || selectedVariant.variantId,
        name: product.name,
        variantName: formatVariantName(selectedVariant),
        thumbnail: getVariantImage(selectedVariant, product),
        size: hasSizes ? selectedSize : "Standard",
        discount:
          (autoDiscountPerUnit + parseFloat(discount.toString() || "0")) *
          quantity,
        type: "product",
        quantity: quantity,
        price: product.sellingPrice,
        bPrice: product.buyingPrice || 0,
        stockId: selectedStockId!,
        brand: product.brand || "",
        category: product.category || "",
        isMinusStock: stockQty <= 0,
      };

      if (onAddToCart) {
        onAddToCart(itemData);
        toast.success("Added to exchange");
        onClose();
      } else {
        await addItemToCart(itemData);
        toast.success(
          `${product.name} (${hasSizes ? selectedSize : "Standard"}) added to cart`
        );
        setQuantity(1);
        setDiscount(0);
        onClose();
      }
    } catch (error: any) {
      toast.error(error.message || "Failed to add to cart");
    } finally {
      setAdding(false);
    }
  };

  if (!product) return null;

  return (
    <>
    <Modal
      {...POS_FULLSCREEN_MODAL_PROPS}
      open={open}
      onCancel={onClose}
      footer={null}
      closeIcon={null}
    >
      {/* Header */}
      <div className="flex justify-between items-start gap-3 px-4 py-3.5 sm:px-6 sm:py-5 border-b border-white/15 bg-brand text-[#f7f6f2] shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/75 font-mono">
              ITEM CONFIGURATOR
            </span>
            {discountPercent > 0 && (
              <span className="bg-red-600 text-white px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider font-mono">
                {discountPercent}% OFF
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg sm:text-xl font-bold text-[#f7f6f2] tracking-tight leading-tight m-0 break-words font-display">
              {product.name}
            </h2>
            {selectedVariant && formatVariantName(selectedVariant) && formatVariantName(selectedVariant) !== "Standard" && (
              <span className="bg-white/12 text-[#f7f6f2] border border-white/20 px-2.5 py-0.5 rounded-lg text-xs font-bold tracking-wider uppercase font-mono">
                {formatVariantName(selectedVariant)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 mt-1">
            <span className="text-sm sm:text-base text-[#f7f6f2] font-extrabold tracking-tight font-mono">
              Rs. {roundedPrice.toLocaleString()}
            </span>
            {discountPercent > 0 && (
              <span className="line-through text-[#87847a] text-xs font-semibold font-mono">
                Rs. {basePrice.toLocaleString()}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex items-center justify-center w-8 h-8 rounded-full text-white/75 hover:text-white hover:bg-white/12 transition-colors cursor-pointer shrink-0 border-none bg-transparent"
        >
          <IconX size={20} />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-y-auto bg-canvas p-3.5 sm:p-6">
        <div className="max-w-6xl mx-auto w-full bg-card border border-card-border rounded-2xl p-4 sm:p-6 shadow-xs">
        {loading ? (
          <div className="flex justify-center py-16">
            <Spin size="large" />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            {/* Left: Product Image & Pricing Summary (5 cols) */}
            <div className="md:col-span-5 flex flex-col gap-4">
              <div className="rounded-2xl border border-card-border overflow-hidden bg-surface shadow-xs">
                <img
                  src={getVariantImage(selectedVariant, product)}
                  alt={product.name}
                  className="w-full h-48 object-cover"
                />
              </div>

              {/* Selected Attributes Chips */}
              <div className="flex flex-wrap gap-1.5">
                {selectedVariant && formatVariantName(selectedVariant) && formatVariantName(selectedVariant) !== "Standard" && (
                  <span className="px-2.5 py-1 rounded-[10px] bg-panel text-text-main text-[11px] font-bold border border-card-border font-mono">
                    {formatVariantName(selectedVariant)}
                  </span>
                )}
                {selectedSize ? (
                  <span className="px-2.5 py-1 rounded-[10px] bg-brand text-white text-[11px] font-bold font-mono">
                    Size: {selectedSize}
                  </span>
                ) : hasSizes ? (
                  <span className="px-2.5 py-1 rounded-[10px] bg-amber-50 text-amber-800 text-[11px] font-bold border border-amber-200 font-mono">
                    Select Size
                  </span>
                ) : null}
              </div>

              {/* Price & Total Summary */}
              <div className="p-4 bg-surface border border-card-border rounded-2xl shadow-xs">
                <div className="flex justify-between mb-1.5 text-xs text-text-sub font-medium">
                  <span>Original Price:</span>
                  <span className="font-bold text-text-main font-mono">Rs. {basePrice.toLocaleString()}</span>
                </div>
                {autoDiscountPerUnit > 0 && (
                  <div className="flex justify-between mb-1.5 text-xs text-emerald-700 font-semibold">
                    <span>Auto Discount ({discountPercent}%):</span>
                    <span className="font-mono">-Rs. {autoDiscountPerUnit.toLocaleString()}</span>
                  </div>
                )}
                {discount > 0 && (
                  <div className="flex justify-between mb-1.5 text-xs text-amber-700 font-semibold">
                    <span>Manual Discount:</span>
                    <span className="font-mono">-Rs. {discount.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between pt-2 mt-2 border-t border-dashed border-border-strong text-xs">
                  <span className="font-bold text-text-sub uppercase font-mono">Unit Price:</span>
                  <span className="font-bold text-text-main font-mono">
                    Rs. {(roundedPrice - discount).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between items-baseline pt-3 mt-3 border-t-2 border-text-main">
                  <span className="font-bold text-xs uppercase tracking-wider text-text-main font-mono">Total Price:</span>
                  <span className="font-extrabold text-2xl text-text-main tracking-tight font-mono">
                    Rs. {((roundedPrice - discount) * quantity).toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Interactive Selections (7 cols) */}
            <div className="md:col-span-7 flex flex-col gap-5">
              {/* Variant Selection */}
              {!hideVariantSelector && !initialVariantId && product.variants && product.variants.length > 1 && (
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-text-muted mb-2.5 font-mono">
                    Select Variant
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    {product.variants.map((variant: any) => {
                      const isSelected =
                        (selectedVariant?.id || selectedVariant?.variantId) ===
                        (variant.id || variant.variantId);
                      return (
                        <div
                          key={variant.id || variant.variantId}
                          onClick={() => {
                            setSelectedVariant(variant);
                            setSelectedSize("");
                          }}
                          className={`flex items-center gap-2.5 p-2 border-2 rounded-xl cursor-pointer transition-colors ${
                            isSelected
                              ? "border-brand bg-brand text-white shadow-xs"
                              : "border-card-border hover:border-brand bg-card text-text-main"
                          }`}
                        >
                          <img
                            src={getVariantImage(variant, product)}
                            alt={variant.variantName || "variant"}
                            width={38}
                            height={38}
                            className="rounded-lg object-cover border border-card-border bg-surface"
                          />
                          <div className="pr-1.5">
                            <p
                              className={`text-xs font-bold leading-tight m-0 ${isSelected ? "text-white" : "text-text-main"}`}
                            >
                              {formatVariantName(variant)}
                            </p>
                            {(variant.discount > 0 || product.discount > 0) && (
                              <span className={`inline-block mt-0.5 text-[9px] font-bold px-1.5 py-0.2 rounded font-mono ${
                                isSelected
                                  ? "bg-white/20 text-white"
                                  : "bg-emerald-50 text-emerald-700"
                              }`}>
                                {(variant.discount || 0) +
                                  (product.discount || 0)}
                                % OFF
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Size Selection */}
              {hasSizes && (
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-text-muted mb-2.5 font-mono">
                    Select Size
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    {availableSizes.map((sizeObj) => {
                      const isSelected = selectedSize === sizeObj.size;
                      const isOutOfStock = sizeObj.stock <= 0;
                      return (
                        <button
                          key={sizeObj.size}
                          onClick={() => setSelectedSize(sizeObj.size)}
                          className={`px-3.5 py-2 border-2 font-bold text-xs uppercase tracking-wider rounded-[10px] transition-colors cursor-pointer font-mono ${
                            isSelected
                              ? "border-brand bg-brand text-white shadow-xs"
                              : isOutOfStock
                                ? "border-card-border text-text-muted hover:border-border-strong bg-surface"
                                : "border-card-border text-text-main hover:border-brand bg-card"
                          }`}
                        >
                          {sizeObj.size}{" "}
                          <span className={`text-[10px] ml-1 font-bold ${isSelected ? "text-emerald-200" : isOutOfStock ? "text-red-500" : "text-text-sub"}`}>
                            ({isOutOfStock ? "0" : sizeObj.stock})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quantity */}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-text-muted mb-2.5 font-mono">
                  Quantity
                </p>
                <div className="flex flex-wrap items-center gap-y-2">
                  <button
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="w-10 h-10 border border-border-strong flex items-center justify-center text-text-main hover:bg-panel rounded-l-[10px] transition-colors active:scale-95 cursor-pointer bg-surface"
                  >
                    <IconMinus size={16} />
                  </button>
                  <input
                    type="number"
                    value={quantity}
                    onChange={(e) =>
                      setQuantity(Math.max(1, parseInt(e.target.value) || 1))
                    }
                    className="w-16 h-10 border-y border-border-strong text-center font-bold text-base focus:outline-none bg-card text-text-main font-mono"
                    min={1}
                  />
                  <button
                    onClick={() => setQuantity(quantity + 1)}
                    className="w-10 h-10 border border-border-strong flex items-center justify-center text-text-main hover:bg-panel rounded-r-[10px] transition-colors active:scale-95 cursor-pointer bg-surface"
                  >
                    <IconPlus size={16} />
                  </button>
                  {hasSizes && selectedSize && (
                    <span className="ml-3 text-xs text-text-sub font-bold uppercase tracking-wider font-mono">
                      Stock: <strong className="text-text-main">{getSelectedStock()}</strong>
                    </span>
                  )}
                  {hasSizes && selectedSize && quantity > getSelectedStock() && (
                    <span className="ml-2 text-[10px] bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-bold uppercase tracking-wider font-mono">
                      Exceeds
                    </span>
                  )}
                </div>
              </div>

              {/* Discount */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-text-muted font-mono">
                      Manual Discount (Rs.)
                    </p>
                    {!isDiscountAllowed && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200 font-mono">
                        <IconLock size={10} /> Locked
                      </span>
                    )}
                  </div>
                  {!isDiscountAllowed && (
                    <button
                      type="button"
                      onClick={() => setShowDiscountAuthModal(true)}
                      className="text-[10px] font-bold uppercase tracking-wider text-brand underline hover:text-brand-hover cursor-pointer font-mono bg-transparent border-none"
                    >
                      Authorize Clearance
                    </button>
                  )}
                </div>
                <InputNumber
                  value={discount}
                  onChange={(val) => {
                    if (!isDiscountAllowed) {
                      toast.error("Blocked: Security clearance 'apply_manual_discount' required");
                      setShowDiscountAuthModal(true);
                      return;
                    }
                    setDiscount(Math.max(0, val || 0));
                  }}
                  disabled={!isDiscountAllowed}
                  min={0}
                  placeholder={!isDiscountAllowed ? "Locked · Permission required" : "0"}
                  className={`w-full font-bold [&_.ant-input-number-input]:!h-10 rounded-[10px] ${
                    !isDiscountAllowed ? "!bg-surface !opacity-70 cursor-not-allowed" : ""
                  }`}
                  size="large"
                />
              </div>
            </div>
          </div>
        )}
        </div>
      </div>

      {/* Footer */}
      <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 px-4 py-3 sm:px-6 sm:py-4 border-t border-card-border bg-surface shrink-0">
        <Button
          onClick={onClose}
          className="h-10 sm:h-11 px-6 rounded-[10px] font-bold text-xs uppercase tracking-wider text-text-sub hover:text-text-main hover:bg-panel border-border-strong cursor-pointer w-full sm:w-auto"
        >
          {onAddToCart ? "CANCEL" : "DONE"}
        </Button>
        <Button
          type="primary"
          onClick={handleAddToCart}
          disabled={!selectedVariant || (hasSizes && !selectedSize) || adding || loading}
          loading={adding}
          className="h-10 sm:h-11 px-8 rounded-[10px] font-bold text-xs uppercase tracking-widest text-white !bg-brand hover:!bg-brand-hover disabled:!bg-panel disabled:!text-text-muted transition-colors w-full sm:w-auto font-mono"
        >
          {onAddToCart ? "ADD TO EXCHANGE" : "ADD TO CART"}
        </Button>
      </div>
    </Modal>

    <POSCredentialVerifyAndRequestAuthorizeForm
      open={showDiscountAuthModal}
      onCancel={() => setShowDiscountAuthModal(false)}
      onSuccess={() => {
        setHasDiscountAuth(true);
        setShowDiscountAuthModal(false);
        toast.success("Manual discount clearance authorized");
      }}
      title="Authorize Manual Discount"
      description="Applying manual discounts requires supervisor or admin security clearance ('apply_manual_discount'). Please enter authorized credentials."
      requiredPermission="apply_manual_discount"
    />
  </>
  );
}
