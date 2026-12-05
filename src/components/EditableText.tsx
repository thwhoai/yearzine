"use client";

import React, { useRef } from "react";

interface EditableTextProps {
  value: string;
  editable?: boolean;
  onCommit?: (nextValue: string) => void;
  className?: string;
  style?: React.CSSProperties;
  as?: "span" | "p" | "h1" | "h2" | "div";
  title?: string;
}

export function EditableText({
  value,
  editable = false,
  onCommit,
  className = "",
  style,
  as = "span",
  title,
}: EditableTextProps) {
  const ref = useRef<HTMLElement | null>(null);
  const Tag = as as React.ElementType;

  const handleBlur = () => {
    if (!editable || !onCommit || !ref.current) return;
    const next = (ref.current.textContent ?? "").replace(/\s+/g, " ").trim();
    if (next && next !== value) {
      onCommit(next);
    } else if (!next && ref.current) {
      ref.current.textContent = value;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      ref.current?.blur();
    } else if (e.key === "Escape" && ref.current) {
      ref.current.textContent = value;
      ref.current.blur();
    }
  };

  return (
    <Tag
      ref={ref}
      contentEditable={editable}
      suppressContentEditableWarning
      onBlur={handleBlur}
      onKeyDown={editable ? handleKeyDown : undefined}
      title={editable ? title ?? "Click to edit" : undefined}
      className={`yz-editable ${className}`}
      style={style}
    >
      {value}
    </Tag>
  );
}
