import {
  WsEventPacket,
  WsEventType,
} from '../types';

type EventHandler<T = unknown> = (data: T) => void;

class WebSocketClient {
  private socket: WebSocket | null = null;
  private listeners: Map<WsEventType, Set<EventHandler<any>>> = new Map();
  private connectionListeners: Set<(connected: boolean) => void> = new Set();
  private reconnectAttempts = 0;
  private reconnectTimeout: number | null = null;
  private pingInterval: number | null = null;
  private isConnected = false;
  private isAuthenticated = false;
  private token: string | null = null;
  private messageQueue: WsEventPacket[] = [];

  constructor() {
    this.listeners = new Map();
  }

  // Determine WebSocket URL
  private getWsUrl(): string {
    const loc = window.location;
    const protocol = loc.protocol === 'https:' ? 'wss:' : 'ws:';
    // If running under Vite dev server port 3000, target backend port 8080 directly or proxy
    return `${protocol}//${loc.host}/ws`;
  }

  connect(token?: string) {
    if (token && token !== this.token) {
      this.token = token;
      this.isAuthenticated = false;
      if (this.socket) {
        try {
          this.socket.close();
        } catch {}
        this.socket = null;
      }
    } else if (token) {
      this.token = token;
    }

    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      if (!this.isAuthenticated && this.token && this.socket.readyState === WebSocket.OPEN) {
        this.rawSend({
          type: 'auth',
          payload: { token: this.token },
          timestamp: new Date().toISOString(),
        });
      }
      return;
    }

    try {
      const url = this.getWsUrl();
      const ws = new WebSocket(this.token ? `${url}?token=${encodeURIComponent(this.token)}` : url);
      this.socket = ws;

      ws.onopen = () => {
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.startHeartbeat();

        // Send auth packet immediately; business queue is flushed upon receiving auth_ack
        if (this.token) {
          this.rawSend({
            type: 'auth',
            payload: { token: this.token },
            timestamp: new Date().toISOString(),
          });
        }
      };

      ws.onmessage = (event) => {
        try {
          const packet: WsEventPacket = JSON.parse(event.data);
          if (packet.type === 'auth_ack') {
            this.isAuthenticated = true;
            this.notifyConnection(true);
            this.flushQueue();
          }
          this.emit(packet.type, packet.payload);
        } catch (err) {
          console.error('Failed to parse WS packet:', err);
        }
      };

      ws.onclose = () => {
        this.handleDisconnect();
      };

      ws.onerror = () => {
        this.handleDisconnect();
      };
    } catch {
      this.handleDisconnect();
    }
  }

  private handleDisconnect() {
    this.isConnected = false;
    this.isAuthenticated = false;
    this.stopHeartbeat();
    this.notifyConnection(false);

    this.reconnectAttempts++;
    const delay = Math.min(1000 * Math.pow(2, Math.min(this.reconnectAttempts, 5)), 10000);
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
    this.reconnectTimeout = window.setTimeout(() => {
      this.connect();
    }, delay);
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    this.pingInterval = window.setInterval(() => {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.send('ping', {});
      }
    }, 25000);
  }

  private stopHeartbeat() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  private flushQueue() {
    while (this.messageQueue.length > 0) {
      const packet = this.messageQueue.shift();
      if (packet) {
        this.rawSend(packet);
      }
    }
  }

  private rawSend(packet: WsEventPacket) {
    const isControlPacket = packet.type === 'auth' || packet.type === 'ping' || packet.type === 'pong';
    if (this.socket && this.socket.readyState === WebSocket.OPEN && (isControlPacket || this.isAuthenticated)) {
      this.socket.send(JSON.stringify(packet));
    } else {
      this.messageQueue.push(packet);
    }
  }

  send<T>(type: WsEventType, payload: T) {
    const packet: WsEventPacket<T> = {
      type,
      payload,
      timestamp: new Date().toISOString(),
    };
    this.rawSend(packet);
  }

  on<T = unknown>(type: WsEventType, handler: EventHandler<T>): () => void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type)!.add(handler);
    return () => this.off(type, handler);
  }

  off<T = unknown>(type: WsEventType, handler: EventHandler<T>) {
    const handlers = this.listeners.get(type);
    if (handlers) {
      handlers.delete(handler);
    }
  }

  private emit<T = unknown>(type: WsEventType, data: T) {
    const handlers = this.listeners.get(type);
    if (handlers) {
      handlers.forEach((h) => h(data));
    }
  }

  onConnectionChange(handler: (connected: boolean) => void): () => void {
    this.connectionListeners.add(handler);
    handler(this.isConnected);
    return () => this.connectionListeners.delete(handler);
  }

  private notifyConnection(connected: boolean) {
    this.connectionListeners.forEach((h) => h(connected));
  }

  disconnect() {
    this.stopHeartbeat();
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    if (this.socket) {
      try {
        this.socket.close();
      } catch {}
      this.socket = null;
    }
    this.token = null;
    this.isConnected = false;
    this.isAuthenticated = false;
    this.messageQueue = [];
    this.notifyConnection(false);
  }

  getIsConnected() {
    return this.isConnected;
  }

  getIsAuthenticated() {
    return this.isAuthenticated;
  }

  isReady() {
    return this.isConnected && this.isAuthenticated && this.socket?.readyState === WebSocket.OPEN;
  }
}

export const wsClient = new WebSocketClient();
