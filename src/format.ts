export const amountText = (value: string | number): string =>
    Number(value).toLocaleString(undefined, { maximumFractionDigits: 8 })
export const priceText = (value: string | number): string =>
    Number(value).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: Math.abs(Number(value)) < 10 ? 5 : 2,
    })
/** An amount of money, without its sign. */
export const moneyText = (value: number): string =>
    Math.abs(value).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })
export const capitalized = (text: string): string =>
    text.charAt(0).toUpperCase() + text.slice(1)
