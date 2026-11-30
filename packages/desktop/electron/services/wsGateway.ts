import { WebSocketServer, WebSocket } from 'ws';
import {
  AccountRouteKey,
  ConnectedAccount,
  WsEvent,
} from '@relaydesk/shared';

export class RelayWsGateway {
  private wss: WebSocketServer | null = null;
  /** 三级路由表：routeKey ([browserId]:[platform]:[accountId]) -> WebSocket */
  private routeSocketMap = new Map<AccountRouteKey, WebSocket>();
  private accounts = new Map<AccountRouteKey, ConnectedAccount>();

  constructor(
    private port: number = 23333,
    private onEvent?: (event: WsEvent) => void
  ) {}

  public start() {
    this.wss = new WebSocketServer({ host: '127.0.0.1', port: this.port });

    this.wss.on('connection', (ws) => {
      ws.on('message', (raw) => {
        try {
          const event = JSON.parse(raw.toString()) as WsEvent;
          this.handleIncomingEvent(ws, event);
        } catch (err) {
          console.error('[RelayWsGateway] Invalid WS payload:', err);
        }
      });

      ws.on('close', () => {
        for (const [routeKey, socket] of this.routeSocketMap.entries()) {
          if (socket === ws) {
            this.routeSocketMap.delete(routeKey);
            const acc = this.accounts.get(routeKey);
            if (acc) {
              acc.online = false;
            }
          }
        }
      });
    });

    console.log(`[RelayWsGateway] Listening on ws://127.0.0.1:${this.port}`);
  }

  private handleIncomingEvent(ws: WebSocket, event: WsEvent) {
    if (event.type === 'REGISTER_ACCOUNT') {
      const { routeKey } = event.payload;
      this.routeSocketMap.set(routeKey, ws);
      this.accounts.set(routeKey, {
        ...event.payload,
        online: true,
        lastHeartbeat: Date.now(),
      });
    } else if (event.type === 'HEARTBEAT') {
      for (const key of event.payload.routeKeys) {
        this.routeSocketMap.set(key, ws);
        const acc = this.accounts.get(key);
        if (acc) {
          acc.online = true;
          acc.lastHeartbeat = Date.now();
        }
      }
    }

    this.onEvent?.(event);
  }

  /** 精准按三级路由键把回复指令投递回对应的浏览器与标签页，绝不串号 */
  public sendReplyToAccount(
    routeKey: AccountRouteKey,
    customerId: string,
    text: string,
    delayMs: number
  ): boolean {
    const targetSocket = this.routeSocketMap.get(routeKey);
    if (!targetSocket || targetSocket.readyState !== WebSocket.OPEN) {
      return false;
    }

    const cmd: WsEvent = {
      type: 'SEND_MESSAGE_COMMAND',
      payload: {
        routeKey,
        customerId,
        text,
        delayMs,
      },
    };
    targetSocket.send(JSON.stringify(cmd));
    return true;
  }

  public getConnectedAccounts(): ConnectedAccount[] {
    return Array.from(this.accounts.values());
  }
}
