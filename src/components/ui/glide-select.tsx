import { cn } from "@/lib/utils"
import { AnimatePresence, m } from "framer-motion"
import { Check, ChevronDown } from "lucide-react"
import * as React from "react"
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

export interface GlideSelectOption {
  value: string
  label: React.ReactNode
  icon?: React.ReactNode
  meta?: React.ReactNode
}

interface GlideSelectProps {
  value: string
  onValueChange: (value: string) => void
  options: GlideSelectOption[]
  triggerContent: React.ReactNode
  triggerClassName?: string
  menuClassName?: string
  align?: "left" | "right"
  placement?: "bottom" | "top" | "auto"
  showChevron?: boolean
  ariaLabel?: string
  disabled?: boolean
}

export function GlideSelect({
  value,
  onValueChange,
  options,
  triggerContent,
  triggerClassName,
  menuClassName,
  align = "left",
  placement = "auto",
  showChevron = true,
  ariaLabel,
  disabled = false,
}: GlideSelectProps) {
  const [open, setOpen] = useState(false)
  const [hoveredValue, setHoveredValue] = useState<string>(value)
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({})
  const [resolvedPlacement, setResolvedPlacement] = useState<"bottom" | "top">("bottom")
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const layoutId = useId()

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return

    const rect = trigger.getBoundingClientRect()
    const viewportHeight = window.innerHeight
    const viewportWidth = window.innerWidth
    const estimatedMenuHeight = Math.min(300, options.length * 34 + 12)
    const spaceBelow = viewportHeight - rect.bottom - 8
    const spaceAbove = rect.top - 8

    let nextPlacement: "bottom" | "top" = "bottom"
    if (placement === "top") {
      nextPlacement = "top"
    } else if (placement === "auto" && spaceBelow < estimatedMenuHeight && spaceAbove > spaceBelow) {
      nextPlacement = "top"
    }
    setResolvedPlacement(nextPlacement)

    const style: React.CSSProperties = {
      position: "fixed",
      minWidth: Math.max(rect.width, 132),
      maxWidth: Math.min(280, viewportWidth - 24),
    }

    if (nextPlacement === "bottom") {
      style.top = rect.bottom + 6
    } else {
      style.bottom = viewportHeight - rect.top + 6
    }

    if (align === "right") {
      style.right = Math.max(12, viewportWidth - rect.right)
    } else {
      style.left = Math.max(12, Math.min(rect.left, viewportWidth - 160))
    }

    setMenuStyle(style)
  }, [align, options.length, placement])

  useLayoutEffect(() => {
    if (!open) return
    setHoveredValue(value)
    updatePosition()
  }, [open, value, updatePosition])

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        setOpen(false)
        triggerRef.current?.focus()
        return
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault()
        if (options.length === 0) return
        const currentIdx = options.findIndex((o) => o.value === hoveredValue)
        const delta = e.key === "ArrowDown" ? 1 : -1
        const nextIdx = currentIdx === -1 ? 0 : (currentIdx + delta + options.length) % options.length
        setHoveredValue(options[nextIdx].value)
        return
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault()
        const active = options.find((o) => o.value === hoveredValue)
        if (active) {
          onValueChange(active.value)
          setOpen(false)
          triggerRef.current?.focus()
        }
      }
    }

    const handleReposition = () => updatePosition()

    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    window.addEventListener("resize", handleReposition)
    window.addEventListener("scroll", handleReposition, true)

    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("resize", handleReposition)
      window.removeEventListener("scroll", handleReposition, true)
    }
  }, [open, hoveredValue, options, onValueChange, updatePosition])

  const transformOrigin =
    resolvedPlacement === "bottom"
      ? align === "right"
        ? "top right"
        : "top left"
      : align === "right"
        ? "bottom right"
        : "bottom left"

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev)
        }}
        className={cn(
          "inline-flex cursor-pointer items-center justify-between gap-1.5 transition-colors focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
          triggerClassName,
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap">{triggerContent}</span>
        {showChevron && (
          <ChevronDown
            className={cn("size-3.5 shrink-0 opacity-60 transition-transform duration-200", open && "rotate-180")}
          />
        )}
      </button>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && (
              <m.div
                ref={menuRef}
                role="listbox"
                data-glide-select-menu="true"
                style={{ ...menuStyle, transformOrigin }}
                initial={{ opacity: 0, scale: 0.92, y: resolvedPlacement === "bottom" ? -6 : 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: resolvedPlacement === "bottom" ? -4 : 4 }}
                transition={{ type: "spring", stiffness: 680, damping: 36, mass: 0.65 }}
                className={cn(
                  "z-[1150] overflow-hidden rounded-xl border border-black/[0.08] bg-white/92 p-1 text-stone-800 shadow-xl shadow-black/10 backdrop-blur-xl dark:border-white/[0.1] dark:bg-stone-900/92 dark:text-stone-100 dark:shadow-black/40",
                  menuClassName,
                )}
                onMouseLeave={() => setHoveredValue(value)}
              >
                <div className="flex max-h-[290px] flex-col gap-0.5 overflow-y-auto scrollbar-hidden">
                  {options.map((option) => {
                    const isSelected = option.value === value
                    const isHovered = option.value === hoveredValue

                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setHoveredValue(option.value)}
                        onClick={() => {
                          onValueChange(option.value)
                          setOpen(false)
                        }}
                        className={cn(
                          "relative flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                          isSelected ? "font-semibold text-stone-950 dark:text-white" : "text-stone-700 dark:text-stone-300",
                        )}
                      >
                        {isHovered && (
                          <m.div
                            layoutId={`glide-select-highlight-${layoutId}`}
                            transition={{ type: "spring", stiffness: 1100, damping: 46, mass: 0.55 }}
                            className="absolute inset-0 z-0 rounded-lg bg-stone-900/[0.06] dark:bg-white/[0.1]"
                          />
                        )}
                        <span className="relative z-10 flex min-w-0 flex-1 items-center gap-2">
                          {option.icon && <span className="flex h-4 w-4 shrink-0 items-center justify-center">{option.icon}</span>}
                          <span className="min-w-0 truncate">{option.label}</span>
                        </span>
                        <span className="relative z-10 flex shrink-0 items-center gap-1.5">
                          {option.meta !== undefined && (
                            <span className="text-[11px] tabular-nums text-muted-foreground">{option.meta}</span>
                          )}
                          <span className="flex w-3.5 items-center justify-center">
                            {isSelected && <Check className="size-3.5 text-stone-900 dark:text-white" />}
                          </span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </m.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  )
}
