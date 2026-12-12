import type { Metadata } from "next";
import "./globals.css";
import { ToastContainer } from "react-toastify";
import { RTCContextProvider } from "../context/RTCContext";
import { Analytics } from "@vercel/analytics/next";

export const metadata: Metadata = {
  title: "Digital Photobooth | Zach Estrella",
  description:
    "Join a room with a friend, see each other live, take 4 synchronized photos and download your photo strip.",
  openGraph: {
    title: "Digital Photobooth | Zach Estrella",
    description:
      "Join a room with a friend, see each other live, take 4 synchronized photos and download your photo strip.",
    siteName: "Digital Photobooth",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Digital Photobooth | Zach Estrella",
    description:
      "Join a room with a friend, see each other live, take 4 synchronized photos and download your photo strip.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-dvh flex flex-col">
        <RTCContextProvider>
          <ToastContainer position="top-right" 
                          hideProgressBar={false}
                          closeOnClick={false}
                          pauseOnHover={true}
                          draggable={true}
                          theme="light"/>
          {children}
        </RTCContextProvider>
        <Analytics />
      </body>
    </html>
  );
}
