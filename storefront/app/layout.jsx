import "./globals.css";
export const metadata = {
  title: "WerkParts — BMW parts catalog",
  description:
    "Find BMW demo parts by model and reserve for pickup in Nairobi.",
};
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
