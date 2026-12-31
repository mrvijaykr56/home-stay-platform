package com.homestay.common.security;

import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.util.Locale;
import java.util.Set;

/**
 * Strict outbound URL validator defending against SSRF (OWASP A01:2025 / A10:2021).
 */
public final class OutboundUrlValidator {

	private static final Set<String> METADATA_HOSTS = Set.of(
			"169.254.169.254",
			"metadata.google.internal",
			"metadata.goog",
			"metadata.azure.com",
			"100.100.100.200");

	private OutboundUrlValidator() {
	}

	public static URI validateExternalUrl(String rawUrl, boolean allowLocalTestLoopback, String settingName) {
		if (rawUrl == null || rawUrl.isBlank()) {
			throw new IllegalArgumentException(settingName + " must not be blank");
		}
		URI uri;
		try {
			uri = URI.create(rawUrl.trim());
		}
		catch (IllegalArgumentException ex) {
			throw new IllegalArgumentException(settingName + " is not a valid URL", ex);
		}
		String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
		String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
		if (host.isBlank() || uri.getRawUserInfo() != null) {
			throw new IllegalArgumentException(settingName + " must specify a clean host without userinfo");
		}
		if (METADATA_HOSTS.contains(host)) {
			throw new IllegalArgumentException(settingName + " targets blocked metadata host");
		}

		boolean isLoopbackLiteral = isLoopbackHost(host);
		if (isLoopbackLiteral) {
			if (!allowLocalTestLoopback || (!"http".equals(scheme) && !"https".equals(scheme))) {
				throw new IllegalArgumentException(settingName + " cannot target loopback host in this environment");
			}
			return uri;
		}

		if (!"https".equals(scheme)) {
			throw new IllegalArgumentException(settingName + " must use HTTPS for external endpoints");
		}
		rejectPrivateOrLinkLocalIpLiteral(host, settingName);
		return uri;
	}

	private static boolean isLoopbackHost(String host) {
		return "localhost".equals(host)
				|| "127.0.0.1".equals(host)
				|| "::1".equals(host)
				|| "[::1]".equals(host);
	}

	private static void rejectPrivateOrLinkLocalIpLiteral(String host, String settingName) {
		String bareHost = host.startsWith("[") && host.endsWith("]")
				? host.substring(1, host.length() - 1)
				: host;
		boolean looksLikeIpLiteral = bareHost.matches("^\\d+\\.\\d+\\.\\d+\\.\\d+$") || bareHost.contains(":");
		if (!looksLikeIpLiteral) {
			return;
		}
		try {
			InetAddress addr = InetAddress.getByName(bareHost);
			if (addr.isAnyLocalAddress()
					|| addr.isLoopbackAddress()
					|| addr.isLinkLocalAddress()
					|| addr.isSiteLocalAddress()
					|| addr.isMulticastAddress()) {
				throw new IllegalArgumentException(settingName + " cannot target private or link-local IP addresses");
			}
		}
		catch (UnknownHostException ex) {
			throw new IllegalArgumentException(settingName + " contains an unparseable IP literal", ex);
		}
	}
}
