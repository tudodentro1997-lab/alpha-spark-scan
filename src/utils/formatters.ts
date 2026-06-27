/**
 * Formata um valor numérico em string de preço USD ($60.840 ou $68.731,25)
 */
export function formatPrice(value?: number | null): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "N/A";
  
  if (value >= 1000) {
    // Para valores maiores ou iguais a 1000, formata com separador de milhar brasileiro
    const formatted = Math.round(value).toLocaleString("pt-BR");
    return `$${formatted}`;
  } else {
    // Para valores fracionários pequenos
    return `$${value.toFixed(4)}`;
  }
}

/**
 * Formata um valor de preço detalhado com decimais (ex: 67.731,25)
 */
export function formatPriceDetail(value?: number | null): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "N/A";
  
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

/**
 * Formata uma taxa de variação percentual (+0,44% ou -5,27%)
 */
export function formatPercent(value?: number | null): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "--";
  const sign = value > 0 ? "+" : "";
  // Substitui ponto por vírgula para manter o padrão profissional pt-BR
  const formatted = value.toFixed(2).replace(".", ",");
  return `${sign}${formatted}%`;
}
