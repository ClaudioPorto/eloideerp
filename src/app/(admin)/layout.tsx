import { AppSidebar } from "@/components/shared/app-sidebar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { ReactNode } from "react"

type LayoutProps = {
    children: ReactNode
}

export default function Layout({children}: LayoutProps) {
    return (
        <SidebarProvider>
            <AppSidebar />
            <SidebarInset>
                <header>Header</header>
                <div>{children}</div>
            </SidebarInset>
        </SidebarProvider>
    )
}