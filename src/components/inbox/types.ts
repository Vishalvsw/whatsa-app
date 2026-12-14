export type ConversationStatus = 'NEEDS_HUMAN' | 'AI_ACTIVE' | 'HUMAN_ACTIVE' | 'RESOLVED';

export type HandlerMode = 'AI' | 'HUMAN';

export type InboxFilter = 'ALL' | 'NEEDS_HUMAN' | 'AI_ACTIVE' | 'ASSIGNED' | 'RESOLVED';

export type IndustryCategory =
  | 'ALL'
  | 'SCHOOL'
  | 'HOME_CLEANING'
  | 'RESTAURANT'
  | 'REAL_ESTATE'
  | 'RETAIL';

export type MessageDirection = 'INBOUND' | 'OUTBOUND' | 'NOTE' | 'SYSTEM';

export type MessageSenderType = 'CONTACT' | 'AI_RECEPTIONIST' | 'AGENT' | 'SYSTEM';

export type DeliveryStatus = 'SENT' | 'DELIVERED' | 'READ';

export interface InboxAttachment {
  name: string;
  type: 'PDF' | 'IMAGE';
  sizeLabel: string;
}

export interface InboxMessage {
  id: string;
  direction: MessageDirection;
  senderType: MessageSenderType;
  senderName: string;
  body: string;
  timestamp: string;
  dateGroup: string;
  deliveryStatus?: DeliveryStatus;
  kbSource?: string;
  templateName?: string;
  attachment?: InboxAttachment;
}

export interface InboxContact {
  id: string;
  name: string;
  phone: string;
  city: string;
  category: Exclude<IndustryCategory, 'ALL'>;
  consentStatus: 'VERIFIED' | 'WITHDRAWN';
  consentSource: string;
  tags: string[];
  lastCampaign?: string;
  crmNote: string;
}

export interface InboxConversation {
  id: string;
  contact: InboxContact;
  status: ConversationStatus;
  handlerMode: HandlerMode;
  assignedAgent: string | null;
  unreadCount: number;
  lastMessageAt: string;
  sortMinutesAgo: number;
  windowHoursRemaining: number; // 0 means 24h care window expired
  whatsappPhoneDisplay: string;
  aiSummary: string;
  handoffReason?: string;
  messages: InboxMessage[];
}

export interface TeamAgent {
  id: string;
  name: string;
  role: string;
}

export interface CannedReply {
  id: string;
  title: string;
  category: string;
  body: string;
}

export interface ApprovedTemplate {
  id: string;
  name: string;
  category: 'UTILITY' | 'MARKETING';
  language: string;
  body: string;
}
