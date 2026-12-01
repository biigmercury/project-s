// Baileys auth state stored in PostgreSQL, one set of keys per business connection,
// encrypted at rest. Replaces Baileys' file-based useMultiFileAuthState.
import {
  BufferJSON,
  initAuthCreds,
  proto,
  type AuthenticationCreds,
  type AuthenticationState,
  type SignalDataTypeMap,
} from "@whiskeysockets/baileys";
import { prisma } from "../../db/prisma.js";
import { env } from "../../config/env.js";
import { decrypt, encrypt } from "../../lib/crypto.js";

const CREDS_KEY = "creds";

export async function useDatabaseAuthState(connectionId: string): Promise<{
  state: AuthenticationState;
  saveCreds: () => Promise<void>;
}> {
  const secret = env().ENCRYPTION_KEY;

  const read = async (key: string): Promise<any> => {
    const row = await prisma.whatsAppAuthKey.findUnique({
      where: { connectionId_key: { connectionId, key } },
    });
    if (!row) return null;
    return JSON.parse(decrypt(row.value, secret), BufferJSON.reviver);
  };

  const write = async (key: string, data: unknown) => {
    const value = encrypt(JSON.stringify(data, BufferJSON.replacer), secret);
    await prisma.whatsAppAuthKey.upsert({
      where: { connectionId_key: { connectionId, key } },
      create: { connectionId, key, value },
      update: { value },
    });
  };

  const remove = async (key: string) => {
    await prisma.whatsAppAuthKey.deleteMany({ where: { connectionId, key } });
  };

  const creds: AuthenticationCreds = (await read(CREDS_KEY)) ?? initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
          const out: { [id: string]: SignalDataTypeMap[T] } = {};
          await Promise.all(
            ids.map(async (id) => {
              let value = await read(`${type}-${id}`);
              if (type === "app-state-sync-key" && value) {
                value = proto.Message.AppStateSyncKeyData.fromObject(value);
              }
              out[id] = value;
            }),
          );
          return out;
        },
        set: async (data) => {
          const tasks: Promise<unknown>[] = [];
          for (const category of Object.keys(data) as (keyof SignalDataTypeMap)[]) {
            for (const [id, value] of Object.entries(data[category] ?? {})) {
              const key = `${category}-${id}`;
              tasks.push(value ? write(key, value) : remove(key));
            }
          }
          await Promise.all(tasks);
        },
      },
    },
    saveCreds: () => write(CREDS_KEY, creds),
  };
}

export async function clearAuthState(connectionId: string): Promise<void> {
  await prisma.whatsAppAuthKey.deleteMany({ where: { connectionId } });
}
