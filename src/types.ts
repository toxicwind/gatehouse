/**
 * Gatehouse Core Type Definitions
 * Two-tier hierarchical tool retrieval runtime and TOON wire compression engine.
 */

export interface ToolParameterProperty {
  type: string;
  description?: string;
  enum?: string[];
  items?: ToolParameterProperty | Record<string, unknown>;
  properties?: Record<string, ToolParameterProperty>;
  required?: string[];
  default?: unknown;
  [key: string]: unknown;
}

export interface ToolParametersSchema {
  type: 'object';
  properties?: Record<string, ToolParameterProperty>;
  required?: string[];
  additionalProperties?: boolean;
  [key: string]: unknown;
}

export interface ToolMetadata {
  lossy?: boolean;
  tags?: string[];
  category?: string;
  version?: string;
  deprecated?: boolean;
  readOnly?: boolean;
  [key: string]: unknown;
}

export interface ToolDefinition {
  id: string;
  name: string;
  description: string;
  parameters: ToolParametersSchema | Record<string, unknown>;
  metadata?: ToolMetadata;
  category?: string;
  lossy?: boolean;
  readOnly?: boolean;
}

export interface CompactToolSignature {
  id: string;
  name: string;
  description: string;
  lossy: boolean;
  category?: string;
  requiredParams?: string[];
  score?: number;
}

export interface TOONHeader {
  count: number;
  keys: string[];
  raw: string;
}

export interface TOONRow {
  values: unknown[];
  raw: string;
}

export interface TOONPayload {
  isToon: boolean;
  header?: TOONHeader;
  rows?: TOONRow[];
  rawString: string;
}

export interface ToolRetrievalResult {
  tools: CompactToolSignature[];
  format: 'toon' | 'json';
  payload: string;
  totalAvailable: number;
  returnedCount: number;
}

export interface GatehouseConfig {
  k1?: number;
  b?: number;
  exactMatchBoost?: number;
  minItemsForToon?: number;
  socketPath?: string;
  port?: number;
  host?: string;
}
