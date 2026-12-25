import { money } from "./shop";
export function Heart() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d="M12 21 3 12C-3 5 6-1 12 6 18-1 27 5 21 12Z" />
    </svg>
  );
}
function Photo({ part: p }) {
  return (
    <span
      className="photo"
      style={{
        backgroundPosition: `${(p.photo % 3) * 50}% ${Math.floor(p.photo / 3) * 50}%`,
      }}
    />
  );
}
function Add({ part, quantity, onAdd, full }) {
  const disabled = quantity >= part.stock;
  return (
    <button
      className={full ? "primary" : "add"}
      disabled={disabled}
      aria-label={"Add " + part.name + " to cart"}
      data-add={part.sku}
      onClick={onAdd}
    >
      {full ? (disabled ? "No more stock" : "Add to cart") : "+"}
    </button>
  );
}
export function Card({ part: p, saved, onSave, onOpen, ...add }) {
  return (
    <article>
      <button
        className="save"
        aria-label={"Save " + p.name}
        aria-pressed={saved}
        onClick={onSave}
      >
        <Heart />
      </button>
      <button
        style={{ width: "100%" }}
        aria-label={"View " + p.name}
        data-view={p.sku}
        onClick={onOpen}
      >
        <Photo part={p} />
      </button>
      <small>
        {p.brand} · {p.sku}
      </small>
      <button className="name" onClick={onOpen}>
        {p.name}
      </button>
      <span className="stock">
        {p.stock ? "● " + p.stock + " in stock" : "Out of stock"}
      </span>
      <div className="row">
        <strong>{money(p.price)}</strong>
        <Add part={p} {...add} />
      </div>
    </article>
  );
}
export function Detail({ part: p, models, ...add }) {
  return (
    <>
      <Photo part={p} />
      <small>
        {p.brand} · {p.sku}
      </small>
      <h2 id="heading">{p.name}</h2>
      <div className="row">
        <strong>{money(p.price)}</strong>
        {p.stock} in stock
      </div>
      <h3>Example fitment</h3>
      {p.models.map((m) => (
        <p key={m}>
          BMW {m} ({models[m].join("–")})
        </p>
      ))}
      <small>
        Illustrative data only. Verify fitment with a supplier before buying.
      </small>
      <Add full part={p} {...add} />
    </>
  );
}
