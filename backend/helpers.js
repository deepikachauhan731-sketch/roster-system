// Ek jagah database errors ko saaf messages mein badalne ke liye
function handleError(res, err, action) {
  if (err.code === "ER_DUP_ENTRY") {
    return res.status(409).json({ error: "This already exists" });
  }
  if (err.code === "ER_ROW_IS_REFERENCED_2") {
    return res.status(409).json({ error: "This is still in use, remove what depends on it first" });
  }
  if (err.code === "ER_NO_REFERENCED_ROW_2") {
    return res.status(400).json({ error: "A linked item does not exist" });
  }
  console.error(err);
  res.status(500).json({ error: "Could not " + action });
}

module.exports = { handleError };
