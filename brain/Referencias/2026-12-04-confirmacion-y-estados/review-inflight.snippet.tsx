// Va dentro del describe de apps/admin-dashboard/test/waiter-retry-sync.test.tsx (usa su createMockServer).
  test("REVIEW-E: Cambiar Mesa while the order is being sent must not drop items", async () => {
    const server = createMockServer({ staffOpenSessionId: "sess-e" });
    const base = global.fetch as any;
    global.fetch = (async (url: any, o: any = {}) => {
      if (o.method === "POST" && String(url).includes("/v1/cart/items") && String(o.body).includes("prod-2")) {
        await new Promise((r) => setTimeout(r, 400));
      }
      return base(url, o);
    }) as any;
    render(<WaiterTerminalPage />);
    await waitFor(() => expect(screen.getByTestId("table-card-tbl-1")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("table-card-tbl-1"));
    await waitFor(() => expect(screen.getByTestId("step-2-menu")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("btn-add-product-prod-1"));
    fireEvent.click(screen.getByTestId("btn-add-product-prod-2"));
    fireEvent.click(screen.getByText(/Revisar Pedido/i));
    await waitFor(() => expect(screen.getByTestId("step-3-review")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("btn-send-to-kitchen"));
    await waitFor(() => expect(server.cartsBySession["sess-e"]?.length).toBe(1));
    fireEvent.click(screen.getByRole("button", { name: /Seleccionar Mesa/i }));
    await waitFor(() => expect(server.confirmedCarts.length).toBe(1), { timeout: 3000 });
    await waitFor(() => expect(screen.getByTestId("order-success-feedback")).toBeInTheDocument());
    expect(server.confirmedCarts[0].map((l) => l.productId)).toEqual(["prod-1", "prod-2"]);
  });
