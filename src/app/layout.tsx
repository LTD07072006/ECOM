import type { Metadata } from "next";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "@fontsource/be-vietnam-pro/800.css";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import "./styles/shell.css";
import "./styles/controls.css";
import "./styles/loading.css";
import { SiteFooter } from "../components/SiteFooter";
import { SiteHeader } from "../components/SiteHeader";
import { onDemandDictionary } from "../lib/i18n";
import { LocaleProvider } from "../lib/i18n/provider";
import { getI18n } from "../lib/i18n/server";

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
		<html lang={uiLocale}>
			<body suppressHydrationWarning>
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
