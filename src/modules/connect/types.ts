export type ConnectProvider =
  | 'youtube'
  | 'canva'
  | 'spotify'
  | 'google_drive'
  | 'google_docs'
  | 'google_classroom';

export type ConnectionStatus =
  | 'CONNECTED'
  | 'NOT_CONNECTED'
  | 'NEEDS_CONFIG'
  | 'DISABLED_BY_ADMIN'
  | 'DISCONNECTED'
  | 'EXPIRED'
  | 'ERROR'
  | 'REVOKED';

export interface ProviderCapability {
  provider: ConnectProvider;
  label: string;
  configured: boolean;
  moduleEnabled: boolean;
  authKind?: 'oauth_3p' | 'google_workspace' | 'public_plus_key' | 'oauth_or_export';
  missingEnvVars: string[];
  requiredScopes?: string[];
  notes: string;
}

export interface UserConnectionItem {
  id?: string;
  provider: ConnectProvider;
  label?: string;
  status: ConnectionStatus;
  moduleEnabled?: boolean;
  configured?: boolean;
  missingEnvVars?: string[];
  requiredScopes?: string[];
  grantedScopes: string[];
  scopes?: string[];
  externalAccountId: string;
  externalAccountName: string;
  tokenExpiresAt: string | null;
  connectedAt?: string | null;
  lastSyncAt: string | null;
  lastSyncedAt?: string | null;
  lastError: string;
  hasServerSessionToken?: boolean;
  updatedAt?: string;
}

export interface ConnectStatusResponse {
  connections: UserConnectionItem[];
  capabilities: Record<ConnectProvider, ProviderCapability>;
  callbackUrls: {
    spotify: string;
    canva: string;
  };
  callbackUriDiagnostics?: {
    appUrl: string;
    spotify: string;
    canva: string;
    spotifyCustomOverride: boolean;
    canvaCustomOverride: boolean;
  };
  googleWorkspaceClient: {
    configured: boolean;
    clientId?: string;
    apiKey: string;
    appId: string;
    missingConfig?: string[];
  };
}

export type TransformationType =
  | 'summary'
  | 'notes'
  | 'outline'
  | 'flashcards'
  | 'exercises'
  | 'exam'
  | 'quiz'
  | 'glossary'
  | 'explanation'
  | 'study_plan';

export interface MediaAnalysisResultItem {
  id: string;
  mediaId: string;
  transformationType: TransformationType;
  title: string;
  resultMarkdown: string;
  resultJson: Record<string, unknown> | null;
  savedNoteId: string | null;
  savedMaterialId: string | null;
  createdAt: string;
}

export interface ImportedMediaItem {
  id: string;
  subjectId: string | null;
  sourceType: 'youtube' | 'video_upload' | 'canva' | 'web_link' | 'google_drive' | 'google_docs' | 'google_classroom';
  sourceUrl: string;
  externalId: string;
  title: string;
  description: string;
  authorName: string;
  thumbnailUrl: string;
  mimeType: string;
  durationSeconds: number | null;
  metadataOnly: boolean;
  status: 'PENDING' | 'METADATA_ONLY' | 'PROCESSING' | 'READY' | 'FAILED';
  errorMessage: string;
  transcriptLength: number;
  extractedTextPreview: string;
  createdAt: string;
  updatedAt: string;
}

export interface ImportedMediaListResponse {
  media: ImportedMediaItem[];
  results: MediaAnalysisResultItem[];
}

export interface ImportedPlaylistTrackItem {
  id: string;
  externalTrackId: string;
  title: string;
  artists: string;
  album: string;
  durationMs: number;
  externalUrl: string;
  trackOrder: number;
}

export interface ImportedPlaylistItem {
  id: string;
  provider: string;
  externalPlaylistId: string;
  title: string;
  description: string;
  coverUrl: string;
  externalUrl: string;
  ownerName: string;
  category: string;
  trackCount: number;
  lastSyncedAt: string | null;
  createdAt: string;
  tracks: ImportedPlaylistTrackItem[];
}

export interface RemoteSpotifyPlaylist {
  id: string;
  name: string;
  description: string;
  coverUrl: string;
  ownerName: string;
  trackCount: number;
  externalUrl: string;
  isPublic: boolean;
  collaborative: boolean;
}

export interface RemoteCanvaDesign {
  id: string;
  title: string;
  thumbnailUrl: string;
  editUrl: string;
  viewUrl: string;
  pageCount: number | null;
  updatedAt: string | null;
}

export interface GoogleDriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  webViewLink: string;
  iconLink: string;
  modifiedTime: string;
  sizeBytes: number;
}

export interface ClassroomCourseMappingItem {
  id: string;
  externalCourseId: string;
  externalCourseName: string;
  externalSection: string;
  subjectId: string | null;
  autoSyncEnabled: boolean;
  lastSyncedAt: string | null;
}

export interface AdminProviderDiagnostic {
  provider: ConnectProvider;
  configured: boolean;
  moduleEnabled: boolean;
  statusLabel:
    | 'Configurado'
    | 'Pendiente de credenciales'
    | 'Conectado'
    | 'Error de autorización'
    | 'Error de permisos'
    | 'Deshabilitado';
  connectedCount: number;
  authErrorCount: number;
  permissionErrorCount: number;
  lastErrorSummary: string;
}

export interface TokenEncryptionDiagnostics {
  keySource:
    | 'CONNECT_TOKEN_ENCRYPTION_KEY'
    | 'TOKEN_ENCRYPTION_KEY'
    | 'FILE_SIGNING_SECRET'
    | 'SUPABASE_SERVICE_ROLE_KEY'
    | 'EPHEMERAL_IN_MEMORY';
  persistentKeyConfigured: boolean;
  hasDedicatedConnectKey: boolean;
}

export interface GoogleWorkspaceDiagnostics {
  source: 'env' | 'database' | 'mixed' | 'unconfigured';
  clientIdFormatOk: boolean;
  apiKeyFormatOk: boolean;
  projectNumberFormatOk: boolean;
  projectAlignmentOk: boolean;
  projectAlignmentMessage: string;
  encryptedAtRest: boolean;
}

export interface AdminConnectOverview {
  capabilities: Record<ConnectProvider, ProviderCapability>;
  providerDiagnostics?: Record<ConnectProvider, AdminProviderDiagnostic>;
  tokenEncryption?: TokenEncryptionDiagnostics;
  callbackUrls: {
    spotify: string;
    canva: string;
  };
  callbackUriDiagnostics?: {
    appUrl: string;
    spotify: string;
    canva: string;
    spotifyCustomOverride: boolean;
    canvaCustomOverride: boolean;
  };
  googleWorkspaceConfig?: {
    configured: boolean;
    clientId: string;
    apiKey?: string;
    hasApiKey?: boolean;
    apiKeyMasked?: string;
    projectId: string;
    projectNumber?: string;
    missingConfig: string[];
    diagnostics?: GoogleWorkspaceDiagnostics;
  };
  totals: {
    connectedAccounts: number;
    importedMedia: number;
    importedPlaylists: number;
    failedJobs: number;
  };
  recentLogs: Array<{
    id: string;
    provider: string;
    action: string;
    status: string;
    details: string;
    createdAt: string;
  }>;
}
