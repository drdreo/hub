import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { legacy_createStore as createStore } from "redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "../auth/hooks/useAuth";
import { createRootReducer } from "../reducers";
import Home from "./Home";

const firebase = vi.hoisted(() => ({
    userUpdate: vi.fn(),
    onAuthUserListener: vi.fn(),
    doSignOut: vi.fn()
}));
vi.mock("../auth/Firebase", () => ({ useFirebase: () => firebase }));
vi.mock("../auth/Firebase/index.js", () => ({ useFirebase: () => firebase }));

const Page = () => {
    useAuth();
    return <Home />;
};

/** Opens the page like a visit does. Returns how the database answers later. */
const visit = () => {
    cleanup();
    render(
        <Provider store={createStore(createRootReducer())}>
            <MemoryRouter>
                <Page />
            </MemoryRouter>
        </Provider>
    );
    const [signedIn, signedOut] = firebase.onAuthUserListener.mock.lastCall;
    return {
        databaseSays: (username, more) => act(() => signedIn({ uid: "u1", username, ...more })),
        signedOut: () => act(() => signedOut())
    };
};
const field = () => screen.getByPlaceholderText("Username");
const storedUser = () => JSON.parse(localStorage.getItem("authUser"));
const type = value => fireEvent.change(field(), { target: { value } });

describe("the username on the home page", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        localStorage.clear();
        firebase.userUpdate.mockClear();
    });
    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it("shows a changed name right away on the next visit", () => {
        visit().databaseSays("Old");
        type("New");
        act(() => vi.advanceTimersByTime(300));
        expect(firebase.userUpdate).toHaveBeenCalledWith("u1", { username: "New" });

        visit();
        expect(field().value).toBe("New");
    });

    it("takes over a name that was changed on another device", () => {
        visit().databaseSays("Old");
        const page = visit();
        expect(field().value).toBe("Old");
        page.databaseSays("New");
        expect(field().value).toBe("New");
    });

    it("keeps what is being typed when the database answers", () => {
        visit().databaseSays("Old");
        const page = visit();
        type("Typing");
        page.databaseSays("Old");
        expect(field().value).toBe("Typing");
    });

    it("replaces a guest name when the player signs in", () => {
        const page = visit();
        type("Guest");
        page.databaseSays("Account");
        expect(field().value).toBe("Account");
    });

    it("keeps a saved name when an older answer from the database comes later", () => {
        visit().databaseSays("Old");
        const page = visit();
        type("New");
        act(() => vi.advanceTimersByTime(300));
        page.databaseSays("Old");
        expect(field().value).toBe("New");
    });

    it("shows the name of the next player after a sign-out", () => {
        const page = visit();
        page.databaseSays("First");
        type("Renamed");
        act(() => vi.advanceTimersByTime(300));
        page.signedOut();
        page.databaseSays("Second", { uid: "u2" });
        expect(field().value).toBe("Second");

        page.signedOut();
        page.databaseSays("Renamed");
        expect(field().value).toBe("Renamed");

        page.signedOut();
        type("Guest");
        page.databaseSays("Second", { uid: "u2" });
        expect(field().value).toBe("Second");
    });

    it("stays signed out when the player signs out before the name is saved", () => {
        const page = visit();
        page.databaseSays("Old");
        type("New");
        page.signedOut();
        act(() => vi.advanceTimersByTime(300));
        expect(storedUser()).toBeNull();
        expect(screen.queryByText("Logout?")).toBeNull();
    });

    it("saves the name into the newest user when the database answers during typing", () => {
        visit().databaseSays("Old", { roles: [] });
        const page = visit();
        type("New");
        page.databaseSays("Old", { roles: ["admin"] });
        act(() => vi.advanceTimersByTime(300));
        expect(storedUser()).toEqual({ uid: "u1", username: "New", roles: ["admin"] });
    });
});
