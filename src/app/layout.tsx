import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";
import "./styles/shell.css";
import "./styles/controls.css";
import "./styles/loading.css";
import { SiteFooter } from "../components/SiteFooter";
import { SiteHeader } from "../components/SiteHeader";
import { onDemandDictionary } from "../lib/i18n";
import { LocaleProvider } from "../lib/i18n/provider";
import { getI18n } from "../lib/i18n/server";

const beVietnamPro = Be_Vietnam_Pro({
	subsets: ["latin", "vietnamese"],
	weight: ["400", "500", "600", "700", "800"],
	display: "swap",
	variable: "--font-sans",
});

export async function generateMetadata(): Promise<Metadata> {
	const { t } = await getI18n();
	return {
		title: t("meta.appTitle"),
		description: t("meta.appDescription"),
		icons: "/icon.svg",
	};
}

export default async function RootLayout({
	children,
}: Readonly<{ children: React.ReactNode }>) {
	const { uiLocale } = await getI18n();
	return (
		<html
			lang={uiLocale}
			className={`${beVietnamPro.variable} ${beVietnamPro.className}`}
		>
			<body className={beVietnamPro.className} suppressHydrationWarning>
				<LocaleProvider
					locale={uiLocale}
					messages={onDemandDictionary(uiLocale)}
				>
					<SiteHeader />
					{children}
					<SiteFooter />
				</LocaleProvider>
			</body>
		</html>
	);
}
