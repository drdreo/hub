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
        databaseSays: username => act(() => signedIn({ uid: "u1", username })),
        signedOut: () => act(() => signedOut())
    };
};
const field = () => screen.getByPlaceholderText("Username");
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
});
