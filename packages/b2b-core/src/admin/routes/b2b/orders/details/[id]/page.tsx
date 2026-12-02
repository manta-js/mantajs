import { Navigate, useParams } from "react-router-dom";

const OrderDetailRedirect = () => {
  const { id } = useParams();
  return <Navigate replace to={`/b2b/orders/${id}`} />;
};

export default OrderDetailRedirect;
