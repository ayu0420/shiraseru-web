// types/web-push.d.ts
declare module "web-push" {
  export interface PushSubscription {
    endpoint: string;
    keys: {
      auth: string;
      p256dh: string;
    };
  }
 
  export interface NotificationPayload {
    title?: string;
    body?: string;
    icon?: string;
    image?: string;
    data?: unknown;
  }
 
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
 
  export function setVapidDetails(
    subject: string,
    publicKey: string,
    privateKey: string
  ): void;
 
  export function sendNotification(
    subscription: PushSubscription,
    payload?: string | Buffer | null,
    options?: {
      TTL?: number;
      vapidDetails?: {
        subject: string;
        publicKey: string;
        privateKey: string;
      };
    }
  ): Promise<unknown>;
}