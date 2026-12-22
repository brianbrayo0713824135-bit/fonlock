"use client";

export default function PrintReceiptButton() {
  return (
    <button
      className="button-primary print-hide"
      onClick={() => window.print()}
      type="button"
    >
      Print / save receipt
    </button>
  );
}
