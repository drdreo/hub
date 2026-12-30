/** Keeps the user in the store and for the next visit, which starts with this copy. */
export const storeAuthUser = authUser => {
    localStorage.setItem("authUser", JSON.stringify(authUser));
    return { type: "AUTH_USER_SET", authUser };
};
