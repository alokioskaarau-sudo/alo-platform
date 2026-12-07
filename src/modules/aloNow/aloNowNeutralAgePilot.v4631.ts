// ALO_V4631: no external calls, no mutations. Neutral synthetic order only.
export function isNeutralAgePilotEvidenceV4631(
  raw:unknown, orderId:string, productId:string
):boolean {
  if(!/^gid:\/\/shopify\/Order\/[1-9][0-9]*$/.test(orderId) ||
     !/^gid:\/\/shopify\/Product\/[1-9][0-9]*$/.test(productId)) return false;
  function obj(value:unknown):Record<string,unknown> {
    return value!==null && typeof value==="object" && !Array.isArray(value)
      ? value as Record<string,unknown> : {};
  }
  const payload=obj(raw);
  const order=obj(obj(payload.data).order);
  const lines=obj(order.lineItems);
  const edges=lines.edges;
  if(payload.errors!=null ||
    order.id!==orderId || order.test!==true ||
    order.cancelledAt!==null || order.displayFinancialStatus!=="PAID" ||
    obj(lines.pageInfo).hasNextPage!==false ||
    !Array.isArray(edges) || edges.length!==1) return false;

  const line=obj(obj(edges[0]).node);
  const product=obj(obj(line.variant).product);
  return typeof line.id==="string" &&
    /^gid:\/\/shopify\/LineItem\/[1-9][0-9]*$/.test(line.id) &&
    line.quantity===1 &&
    product.id===productId &&
    product.title==="ALO NOW ALTERSPRÜFUNG TESTARTIKEL" &&
    obj(product.ageRequirement).value==="AGE_18";
}
