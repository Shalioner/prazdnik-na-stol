import { describe, expect, it } from "vitest";
import {
  applyDemoPartialPurchase,
  buildPushbuttonSmsMessages,
  combineWalletWithNextCertificate,
  createDemoCertificateWallet,
  DEFAULT_DEMO_VOUCHER_CODE,
  DEMO_HOTLINE_MASK,
  DEMO_SYNTHETIC_PHONE_MASK,
  sanitizeDemoPhoneMask,
  suggestDemoPartialSpendRub,
} from "../src/core/certificateDelivery";

describe("3-channel certificate delivery & zero-burn remainder (152-FZ 0-PII)", () => {
  it("keeps 10 RUB non-burning remainder after 4 990 RUB purchase and combines with next 5 000 RUB certificate", () => {
    const w0 = createDemoCertificateWallet(5000);
    expect(w0.nominalRub).toBe(5000);
    expect(w0.remainingRub).toBe(5000);
    expect(w0.voucherCode).toBe(DEFAULT_DEMO_VOUCHER_CODE);
    expect(w0.voucherCode).toBe("5555-5555");
    expect(suggestDemoPartialSpendRub(w0.remainingRub)).toBe(4990);

    const buy = applyDemoPartialPurchase(w0);
    expect(buy.ok).toBe(true);
    expect(buy.spentNowRub).toBe(4990);
    expect(buy.wallet.remainingRub).toBe(10);
    expect(buy.wallet.spentRub).toBe(4990);
    expect(buy.smsText).toContain("НЕ сгорает");

    const combined = combineWalletWithNextCertificate(buy.wallet, 5000);
    expect(combined.addedRub).toBe(5000);
    expect(combined.wallet.remainingRub).toBe(5010);
    expect(combined.wallet.combinedCertificatesCount).toBe(2);
    expect(combined.smsText).toContain("5\u00a0010");
  });

  it("renders push-button phone SMS messages with 5555 demo markers, demo hotline, and strict 0-PII", () => {
    expect(DEMO_SYNTHETIC_PHONE_MASK).toBe("+7 555 ***-**-55");
    expect(DEMO_HOTLINE_MASK).toBe("8-800-555-55-55 (ДЕМО)");
    expect(sanitizeDemoPhoneMask("+7 999 123-45-67")).toBe(DEMO_SYNTHETIC_PHONE_MASK);
    expect(sanitizeDemoPhoneMask("+7 555 ***-**-55")).toBe("+7 555 ***-**-55");

    const w0 = createDemoCertificateWallet(5000, "5555-5555");
    const w1 = applyDemoPartialPurchase(w0).wallet;
    const w2 = combineWalletWithNextCertificate(w1, 5000).wallet;

    const msgs = buildPushbuttonSmsMessages(w2, "+7 999 123-45-67");
    expect(msgs).toHaveLength(3);
    expect(msgs.every((m) => m.text.startsWith("[ДЕМО-ПРИМЕР]"))).toBe(true);
    expect(msgs[0].text).toContain("5555-5555");
    expect(msgs[0].text).toContain(DEMO_HOTLINE_MASK);
    expect(msgs[0].text).not.toContain("8-800-555-55-05");
    expect(msgs[1].text).toContain("10");
    expect(msgs[1].text).toContain("НЕ сгорает");
    expect(msgs[2].text).toContain("5\u00a0010");
    // No unmasked PII phones may ever leak
    expect(msgs.map((m) => m.sender + m.text).join(" ")).not.toMatch(/999\s*123/);
  });
});
