"use client";

import { useState, useEffect } from "react";
import { api } from "@/lib/api-client";

export default function ProductsPage() {
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchProducts();
  }, []);

  async function fetchProducts() {
    try {
      const res = await api<{ data: any[] }>("/api/products");
      setProducts(res.data);
    } catch (e) {
      console.error("Failed to fetch products", e);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Products</h1>
        <button className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm font-medium">
          + Add Product
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse border-slate-200">
          <thead>
            <tr className="bg-slate-50 text-slate-600 text-sm">
              <th className="p-3 font-medium">Name</th>
              <th className="p-3 font-medium">SKU</th>
              <th className="p-3 font-medium text-right">Unit Price</th>
              <th className="p-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) => (
              <tr key={product.id} className="hover:bg-slate-50">
                <td className="p-3 text-slate-900">{product.name}</td>
                <td className="p-3 text-slate-600">{product.sku}</td>
                <td className="p-3 text-slate-900 text-right">${product.unitPrice}</td>
                <td className="p-3">
                  <span className="px-2 py-1 rounded-xs bg-green-100 text-green-700 text-xs">
                    Active
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
