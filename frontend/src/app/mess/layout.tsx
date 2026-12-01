import { MessAuthProvider } from "@/components/mess/MessAuthContext";

export default function MessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <MessAuthProvider>{children}</MessAuthProvider>;
}
