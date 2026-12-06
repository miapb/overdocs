/** What the web shop sends when a customer checks out. */
export interface OrderRequest {
  items: { sku: string; quantity: number }[];
}

/**
 * Places an order and returns its id. Payment starts on the server.
 * @param baseUrl where the Shop API runs
 */
export async function createOrder(baseUrl: string, order: OrderRequest): Promise<string> {
  const res = await fetch(`${baseUrl}/orders`, { method: 'POST', body: JSON.stringify(order) });
  return ((await res.json()) as { id: string }).id;
}
