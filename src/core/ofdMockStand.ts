import { RECEIPT_HASH_RE } from "./sanitize";
import { LocalBrowserStoreClient } from "./transport";
import type { TransportClient } from "./types";

export interface OfdStandStepResult {
  step: number;
  method: "GET" | "POST";
  endpoint: string;
  label: string;
  httpStatus: number;
  ok: boolean;
  durationMs: number;
  summary: string;
}

export interface OfdStandRunReport {
  standMode: "in_process_mock" | "http_mock_server";
  standLabel: string;
  contractFile: "docs/openapi-core.yaml";
  regionId: string;
  amountRub: number;
  posTerminalId: string;
  allPassed: boolean;
  totalDurationMs: number;
  qrJti: string;
  replayBlocked410: boolean;
  forgedBlocked403: boolean;
  receiptHash: string;
  caseCode: string;
  finalImpactStatus: string;
  ledgerContainsReceipt: boolean;
  piiFreeVerified: boolean;
  steps: OfdStandStepResult[];
}

const JTI_RE = /^X5Q-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;
const CASE_CODE_RE = /^X5F-[A-Z0-9-]+$/;
let standOpSeq = 0;

/**
 * Изолированный in-memory клиент для безопасного прогона тестового стенда в браузере
 * без изменения пользовательского localStorage, без BroadcastChannel и без сетевых вызовов.
 */
export function createIsolatedMemoryTransport(): LocalBrowserStoreClient {
  const mem = new Map<string, string>();
  return new LocalBrowserStoreClient(
    {
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => {
        mem.set(k, v);
      },
      removeItem: (k) => {
        mem.delete(k);
      },
    },
    { broadcast: false },
  );
}

function nowPerfMs(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

export interface OfdStandOptions {
  regionId?: string;
  amountRub?: number;
  posTerminalId?: string;
  standMode?: "in_process_mock" | "http_mock_server";
}

/**
 * Прогоняет полный сквозной цикл обмена по контракту docs/openapi-core.yaml:
 * 1) расчёт корзины (POST /x5/charity/holiday-basket)
 * 2) выпуск одноразового QR-токена (POST /x5/charity/qr-token)
 * 3) гашение на кассе ОФД + проверка 403 на подделке + проверка 410 на повторном скане (POST /x5/charity/qr-redeem)
 * 4) фискализация 0-PII чека X5D-* + проверка идемпотентности + сверка реестра (POST /x5/event-donate, GET /x5/charity/ledger)
 * 5) проверка и перевод статуса в «Треке помощи» pooled -> issued -> redeemed (GET/POST /x5/charity/impact/*)
 */
export async function runOfdIntegrationStand(
  client: TransportClient = createIsolatedMemoryTransport(),
  options: OfdStandOptions = {},
): Promise<OfdStandRunReport> {
  const regionId = options.regionId || "sa";
  const amountRub = options.amountRub ?? 5000;
  const posTerminalId = options.posTerminalId || "X5-TEST-POS-5555";
  const standMode = options.standMode || "in_process_mock";
  const standLabel =
    standMode === "http_mock_server"
      ? "ТЕСТОВЫЙ СТЕНД · локальный HTTP-мок ОФД/X5 API (5555)"
      : "ТЕСТОВЫЙ СТЕНД · локальный in-process мок ОФД/X5 API (5555, без реального фискального накопителя)";

  const steps: OfdStandStepResult[] = [];
  const runStart = nowPerfMs();

  let qrJti = "";
  let qrSignature = "";
  let forgedBlocked403 = false;
  let replayBlocked410 = false;
  let receiptHash = "";
  let caseCode = "";
  let finalImpactStatus = "";
  let ledgerContainsReceipt = false;
  let piiFreeVerified = false;

  // Step 1: POST /x5/charity/holiday-basket
  {
    const t0 = nowPerfMs();
    const res = await client.post<Record<string, unknown>>("/x5/charity/holiday-basket", {
      regionId,
      settlement: "city",
      budget: amountRub,
      x5CharityDiscount: false,
      diet: {
        household: "family_kids",
        noSugar: false,
        gentleDiet: false,
        noOven: false,
      },
    });
    const dur = Math.max(0.1, Number((nowPerfMs() - t0).toFixed(1)));
    const basket = (res.data?.basket ?? res.data) as Record<string, unknown> | undefined;
    const totalFinal = Number(basket?.totalFinalRub ?? basket?.totalFinal ?? 0);
    const items = Array.isArray(basket?.items) ? basket.items : [];
    const okStep = Boolean(res.success && totalFinal > 0 && totalFinal <= amountRub && items.length > 0);
    steps.push({
      step: 1,
      method: "POST",
      endpoint: "/x5/charity/holiday-basket",
      label: "Расчёт корзины по Росстату",
      httpStatus: res.success ? 200 : Number(res.data?.httpStatus ?? res.data?.status ?? 400),
      ok: okStep,
      durationMs: dur,
      summary: okStep
        ? `Регион ${regionId}: ${items.length} поз. на ${totalFinal.toLocaleString("ru-RU")} ₽ (бюджет ${amountRub.toLocaleString("ru-RU")} ₽)`
        : res.error || "Некорректный ответ конструктора",
    });
  }

  // Step 2: POST /x5/charity/qr-token
  {
    const t0 = nowPerfMs();
    const res = await client.post<Record<string, unknown>>("/x5/charity/qr-token", {
      amountRub,
      regionId,
      ttlSeconds: 300,
    });
    const dur = Math.max(0.1, Number((nowPerfMs() - t0).toFixed(1)));
    qrJti = typeof res.data?.jti === "string" ? res.data.jti : "";
    qrSignature = typeof res.data?.signature === "string" ? res.data.signature : "";
    const okStep = Boolean(
      res.success &&
        JTI_RE.test(qrJti) &&
        qrSignature.length > 0 &&
        res.data?.singleUse === true &&
        typeof res.data?.qrPayload === "string",
    );
    steps.push({
      step: 2,
      method: "POST",
      endpoint: "/x5/charity/qr-token",
      label: "Выпуск одноразового QR-токена",
      httpStatus: res.success ? 200 : Number(res.data?.httpStatus ?? res.data?.status ?? 400),
      ok: okStep,
      durationMs: dur,
      summary: okStep
        ? `Выдан ${qrJti} (TTL 300 с, singleUse=true, подпись выдана)`
        : res.error || "Ошибка выпуска QR-токена",
    });
  }

  // Step 3: POST /x5/charity/qr-redeem (forged 403 + valid 200 + replay 410)
  {
    const t0 = nowPerfMs();
    const forged = await client.post<Record<string, unknown>>("/x5/charity/qr-redeem", {
      jti: qrJti,
      signature: "FORGED_SIG_5555",
      posTerminalId,
      chain: "5ka",
    });
    const forgedStatus = Number(forged.data?.httpStatus ?? forged.data?.status ?? 0);
    forgedBlocked403 = !forged.success && forgedStatus === 403;

    const valid = await client.post<Record<string, unknown>>("/x5/charity/qr-redeem", {
      jti: qrJti,
      signature: qrSignature,
      posTerminalId,
      chain: "5ka",
    });
    const validOk = Boolean(valid.success && valid.data?.redeemed === true && valid.data?.code === "REDEEMED");

    const replay = await client.post<Record<string, unknown>>("/x5/charity/qr-redeem", {
      jti: qrJti,
      signature: qrSignature,
      posTerminalId,
      chain: "5ka",
    });
    const replayStatus = Number(replay.data?.httpStatus ?? replay.data?.status ?? 0);
    replayBlocked410 =
      !replay.success && replayStatus === 410 && replay.data?.code === "TOKEN_ALREADY_USED";

    const dur = Math.max(0.1, Number((nowPerfMs() - t0).toFixed(1)));
    const okStep = forgedBlocked403 && validOk && replayBlocked410;
    steps.push({
      step: 3,
      method: "POST",
      endpoint: "/x5/charity/qr-redeem",
      label: "Гашение на кассе ОФД + антифрод",
      httpStatus: validOk ? 200 : Number(valid.data?.httpStatus ?? valid.data?.status ?? 400),
      ok: okStep,
      durationMs: dur,
      summary: okStep
        ? `Касса ${posTerminalId}: погашен 200 OK; подделка → 403; повторный скан → 410 TOKEN_ALREADY_USED`
        : `forged403=${forgedBlocked403}, valid=${validOk}, replay410=${replayBlocked410}`,
    });
  }

  // Step 4: POST /x5/event-donate (idempotent) + GET /x5/charity/ledger
  {
    const t0 = nowPerfMs();
    standOpSeq += 1;
    const opId = `ofd-stand-5555-${Date.now()}-${standOpSeq}-${Math.floor(Math.random() * 1e6)}`;
    const donate = await client.post<Record<string, unknown>>("/x5/event-donate", {
      amountRub,
      chain: "5ka",
      regionId,
      dietHousehold: "family_kids",
      campaignIds: ["prazdnik"],
      source: "Авточек (демо) · Тестовый стенд 5555",
      operationId: opId,
    });
    const replayDonate = await client.post<Record<string, unknown>>("/x5/event-donate", {
      amountRub,
      chain: "5ka",
      regionId,
      dietHousehold: "family_kids",
      campaignIds: ["prazdnik"],
      source: "Авточек (демо) · Тестовый стенд 5555",
      operationId: opId,
    });
    const ledgerEntry = (donate.data?.ledgerEntry ?? donate.data?.entry) as Record<string, unknown> | undefined;
    receiptHash =
      typeof donate.data?.receiptHash === "string"
        ? donate.data.receiptHash
        : typeof ledgerEntry?.receiptHash === "string"
          ? ledgerEntry.receiptHash
          : "";
    const replayOk = Boolean(replayDonate.success && replayDonate.data?.idempotentReplay === true);

    const ledgerRes = await client.get<Record<string, unknown>>("/x5/charity/ledger");
    const ledgerList = Array.isArray(ledgerRes.data?.ledger)
      ? (ledgerRes.data.ledger as Array<Record<string, unknown>>)
      : [];
    const csvStr = typeof ledgerRes.data?.csv === "string" ? ledgerRes.data.csv : "";
    const jsonStr = typeof ledgerRes.data?.json === "string" ? ledgerRes.data.json : "";
    ledgerContainsReceipt = Boolean(
      receiptHash && ledgerList.some((e) => e.receiptHash === receiptHash) && csvStr.includes(receiptHash),
    );
    piiFreeVerified = !/(\+7\s?\d{3}|@\w+\.\w+|Иванов|Петров)/i.test(`${csvStr}\n${jsonStr}`);

    const dur = Math.max(0.1, Number((nowPerfMs() - t0).toFixed(1)));
    const okStep = Boolean(
      donate.success &&
        RECEIPT_HASH_RE.test(receiptHash) &&
        replayOk &&
        ledgerRes.success &&
        ledgerContainsReceipt &&
        piiFreeVerified,
    );
    steps.push({
      step: 4,
      method: "POST",
      endpoint: "/x5/event-donate + /x5/charity/ledger",
      label: "Регистрация 0-PII чека и реестр",
      httpStatus: donate.success ? 200 : Number(donate.data?.httpStatus ?? donate.data?.status ?? 400),
      ok: okStep,
      durationMs: dur,
      summary: okStep
        ? `Чек ${receiptHash} в реестре (JSON+CSV, без ПДн); дубль operationId → idempotentReplay=true`
        : `receiptHash=${receiptHash}, replay=${replayOk}, inLedger=${ledgerContainsReceipt}`,
    });
  }

  // Step 5: GET /x5/charity/impact/{receiptHash} -> POST /x5/charity/impact/simulate-step (issued -> redeemed)
  {
    const t0 = nowPerfMs();
    const initial = await client.get<Record<string, unknown>>(`/x5/charity/impact/${receiptHash}`);
    const issued = await client.post<Record<string, unknown>>("/x5/charity/impact/simulate-step", {
      receiptHash,
      targetStatus: "issued",
    });
    const redeemed = await client.post<Record<string, unknown>>("/x5/charity/impact/simulate-step", {
      receiptHash,
      targetStatus: "redeemed",
    });
    const initImpact = initial.data?.impact as Record<string, unknown> | undefined;
    const finalImpact = redeemed.data?.impact as Record<string, unknown> | undefined;
    caseCode = typeof finalImpact?.caseCode === "string" ? finalImpact.caseCode : "";
    finalImpactStatus = typeof finalImpact?.status === "string" ? finalImpact.status : "";
    const initStatus = typeof initImpact?.status === "string" ? initImpact.status : "";
    const issuedStatus = typeof issued.data?.impactStatus === "string" ? issued.data.impactStatus : "";
    const dur = Math.max(0.1, Number((nowPerfMs() - t0).toFixed(1)));
    const okStep = Boolean(
      initial.success &&
        issued.success &&
        issuedStatus === "issued" &&
        redeemed.success &&
        CASE_CODE_RE.test(caseCode) &&
        finalImpactStatus === "redeemed",
    );
    const transitionText =
      initStatus && initStatus !== "issued"
        ? `${initStatus} → issued → ${finalImpactStatus}`
        : `issued → ${finalImpactStatus}`;
    steps.push({
      step: 5,
      method: "GET",
      endpoint: "/x5/charity/impact/{receiptHash}",
      label: "Статус в «Треке помощи» (0-PII)",
      httpStatus: redeemed.success ? 200 : Number(redeemed.data?.httpStatus ?? redeemed.data?.status ?? 400),
      ok: okStep,
      durationMs: dur,
      summary: okStep
        ? `Кейс ${caseCode}: ${transitionText} (Погашен на кассе)`
        : `init=${initial.success}, issued=${issuedStatus}, finalStatus=${finalImpactStatus}`,
    });
  }

  const totalDurationMs = Math.max(0.5, Number((nowPerfMs() - runStart).toFixed(1)));
  return {
    standMode,
    standLabel,
    contractFile: "docs/openapi-core.yaml",
    regionId,
    amountRub,
    posTerminalId,
    allPassed: steps.every((s) => s.ok),
    totalDurationMs,
    qrJti,
    replayBlocked410,
    forgedBlocked403,
    receiptHash,
    caseCode,
    finalImpactStatus,
    ledgerContainsReceipt,
    piiFreeVerified,
    steps,
  };
}
