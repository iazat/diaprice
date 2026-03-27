import { PRICE_LIST } from "@/lib/price-data"

/**
 * Simple read-only list of all services.
 */
export function PriceList() {
  return (
    <div className="space-y-4">
      {PRICE_LIST.map((category) => (
        <div key={category.category}>
          <h3 className="font-medium">{category.emoji} {category.category}</h3>
          <ul className="text-sm list-disc ml-4">
            {category.items.map((item) => <li key={item.id}>{item.name}</li>)}
          </ul>
        </div>
      ))}
    </div>
  )
}
