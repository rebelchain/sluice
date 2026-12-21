"use client";

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { DEPLOYMENT } from "@/lib/stellar";

interface WalletContextValue {
  address: string | null;
  connecting: boolean;
  error: string | null;
  connect: () => Promise<string | null>;
  disconnect: () => Promise<void>;
  signTransaction: (txXdr: string) => Promise<string>;
}

const WalletContext = createContext<WalletContextValue | null>(null);

type SwkSdkModule = typeof import("@creit.tech/stellar-wallets-kit/sdk");

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kitReadyRef = useRef<SwkSdkModule["StellarWalletsKit"] | null>(null);

  const ensureKit = useCallback(async () => {
    if (typeof window === "undefined") {
      throw new Error("Wallet kit is only available in the browser");
    }
    if (kitReadyRef.current) {
      return kitReadyRef.current;
    }

    const [{ StellarWalletsKit }, { defaultModules }, { KitEventType, Networks }] =
      await Promise.all([
        import("@creit.tech/stellar-wallets-kit/sdk"),
        import("@creit.tech/stellar-wallets-kit/modules/utils"),
        import("@creit.tech/stellar-wallets-kit/types"),
      ]);

    StellarWalletsKit.init({
      network: Networks.TESTNET,
      modules: defaultModules(),
    });

    StellarWalletsKit.on(KitEventType.STATE_UPDATED, (event) => {
      if (event.payload.address) {
        setAddress(event.payload.address);
      }
    });

    StellarWalletsKit.on(KitEventType.DISCONNECT, () => {
      setAddress(null);
    });

    kitReadyRef.current = StellarWalletsKit;
    return StellarWalletsKit;
  }, []);

  const connect = useCallback(async (): Promise<string | null> => {
    setConnecting(true);
    setError(null);
    try {
      const kit = await ensureKit();
      const result = await kit.authModal();
      if (result?.address) {
        setAddress(result.address);
        return result.address;
      }
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Wallet connection cancelled";
      setError(msg);
      return null;
    } finally {
      setConnecting(false);
    }
  }, [ensureKit]);

  const disconnect = useCallback(async () => {
    setError(null);
    try {
      if (kitReadyRef.current) {
        await kitReadyRef.current.disconnect();
      }
    } catch {
      // Ignore disconnect errors from unloaded extensions
    } finally {
      setAddress(null);
    }
  }, []);

  const signTransaction = useCallback(
    async (txXdr: string): Promise<string> => {
      const kit = await ensureKit();
      const activeAddress = address ?? (await kit.getAddress()).address;
      const { signedTxXdr } = await kit.signTransaction(txXdr, {
        networkPassphrase: DEPLOYMENT.networkPassphrase,
        address: activeAddress,
      });
      return signedTxXdr;
    },
    [address, ensureKit],
  );

  return (
    <WalletContext.Provider
      value={{ address, connecting, error, connect, disconnect, signTransaction }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error("useWallet must be used inside WalletProvider");
  }
  return ctx;
}
