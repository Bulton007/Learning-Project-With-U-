const riel = new Intl.NumberFormat('en-US')
export const money = amount => riel.format(amount) + ' KHR'
