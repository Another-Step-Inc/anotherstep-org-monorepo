/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    user: {
      id: string;
      email: string;
      name: string;
      role: string;
      wordpressUserId: number;
      wordpressRoles: string[];
      portalRoles: string[];
      wordpressCapabilities: Record<string, boolean>;
    } | null;
  }
}
