"use client";

import { Pill, type Tone } from "./common";
import {
  INSPECTION_RESULT_LABELS, INSPECTION_STATUS_LABELS, INSPECTION_TYPE_LABELS, ITP_STATUS_LABELS,
  NCR_SEVERITY_LABELS, NCR_STATUS_LABELS, TEST_RESULT_LABELS,
  type InspectionResult, type InspectionStatus, type InspectionType, type ItpStatus,
  type NcrSeverity, type NcrStatus, type TestResult
} from "@/lib/api/qualityAPI";

const ITP_TONES: Record<ItpStatus, Tone> = { draft: "gray", active: "green", archived: "gray" };
const INSPECTION_STATUS_TONES: Record<InspectionStatus, Tone> = { requested: "blue", inspected: "amber", signed_off: "green", cancelled: "gray" };
const RESULT_TONES: Record<InspectionResult, Tone> = { approved: "green", approved_with_comments: "amber", rejected: "red" };
const TEST_TONES: Record<TestResult, Tone> = { pending: "gray", pass: "green", fail: "red" };
const NCR_STATUS_TONES: Record<NcrStatus, Tone> = { open: "red", action_taken: "amber", verified: "blue", closed: "green" };
const SEVERITY_TONES: Record<NcrSeverity, Tone> = { minor: "gray", major: "amber", critical: "red" };
const TYPE_TONES: Record<InspectionType, Tone> = { hold: "red", witness: "purple", review: "blue" };

export const ItpStatusBadge = ({ status }: { status: ItpStatus }) => <Pill tone={ITP_TONES[status]}>{ITP_STATUS_LABELS[status]}</Pill>;

export const InspectionStatusBadge = ({ status }: { status: InspectionStatus }) =>
  <Pill tone={INSPECTION_STATUS_TONES[status]}>{INSPECTION_STATUS_LABELS[status]}</Pill>;

export const InspectionResultBadge = ({ result }: { result?: InspectionResult }) =>
  result ? <Pill tone={RESULT_TONES[result]}>{INSPECTION_RESULT_LABELS[result]}</Pill> : null;

export const InspectionTypeBadge = ({ type }: { type: InspectionType }) => <Pill tone={TYPE_TONES[type]}>{INSPECTION_TYPE_LABELS[type]}</Pill>;

export const TestResultBadge = ({ result }: { result: TestResult }) => <Pill tone={TEST_TONES[result]}>{TEST_RESULT_LABELS[result]}</Pill>;

export const NcrStatusBadge = ({ status }: { status: NcrStatus }) => <Pill tone={NCR_STATUS_TONES[status]}>{NCR_STATUS_LABELS[status]}</Pill>;

export const SeverityBadge = ({ severity }: { severity: NcrSeverity }) => <Pill tone={SEVERITY_TONES[severity]}>{NCR_SEVERITY_LABELS[severity]}</Pill>;
